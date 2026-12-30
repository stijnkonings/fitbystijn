const recipient = 'fitbystijn@arion.be';
const interests = ['Personal training', 'Groepstraining', 'Combinatie van beide', '10-beurtenkaart', 'Ik weet het nog niet'];
const unavailable = 'Versturen lukt momenteel niet. Probeer later opnieuw of mail naar fitbystijn@arion.be.';
const sent = 'Bedankt. Je aanvraag is verstuurd.';

function contactResponse(request, message, status, headers = {}) {
  const options = { status, headers: { 'Cache-Control': 'no-store', ...headers } };
  if (request.headers.get('Accept')?.includes('application/json')) {
    return Response.json({ message }, options);
  }
  return new Response(`<!doctype html><html lang="nl-BE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Kennismaking | FIT by stijn</title></head><body><main><p>${message}</p><p><a href="/#contact">Terug naar contact</a> of <a href="mailto:${recipient}">mail rechtstreeks</a>.</p></main></body></html>`, {
    ...options,
    headers: { ...options.headers, 'Content-Type': 'text/html; charset=utf-8' },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/contact') return env.ASSETS.fetch(request);
    if (request.method !== 'POST') {
      return contactResponse(request, 'Gebruik het contactformulier om een aanvraag te versturen.', 405, { Allow: 'POST' });
    }
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return contactResponse(request, 'Open het formulier op fitbystijn.be en probeer opnieuw.', 403);
    if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/x-www-form-urlencoded')) {
      return contactResponse(request, 'Gebruik het contactformulier op de website.', 415);
    }
    try {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const { success } = await env.CONTACT_LIMIT.limit({ key: ip });
      if (!success) return contactResponse(request, 'Te veel aanvragen. Probeer het over een minuut opnieuw.', 429, { 'Retry-After': '60' });
      const limit = 26000;
      let size = 0;
      const decoder = new TextDecoder();
      let body = '';
      for await (const chunk of request.body ?? []) {
        size += chunk.byteLength;
        if (size > limit) return contactResponse(request, 'Je aanvraag is te lang.', 413);
        body += decoder.decode(chunk, { stream: true });
      }
      const fields = new URLSearchParams(body + decoder.decode());
      if (fields.get('website')) return contactResponse(request, 'Je aanvraag kon niet worden verwerkt.', 400);
      const name = fields.get('naam')?.trim() || '';
      const email = fields.get('email')?.trim() || '';
      const interest = fields.get('interesse')?.trim() || '';
      const goal = fields.get('doel')?.trim() || '';
      if (!name || name.length > 120 || email.length > 254 || !/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(email) ||
          goal.length > 2000 || (interest && !interests.includes(interest))) {
        return contactResponse(request, 'Controleer je naam, e-mailadres en de andere velden.', 400);
      }
      await env.CONTACT_EMAIL.send({
        from: { email: 'formulier@fitbystijn.be', name: 'FIT by stijn' },
        to: recipient,
        replyTo: email,
        subject: 'Nieuwe kennismakingsaanvraag via FIT by stijn',
        text: ['Naam: ' + name, 'E-mailadres: ' + email, 'Interesse: ' + (interest || 'Niet opgegeven'), '', 'Trainingsdoel:', goal || 'Niet opgegeven'].join('\n'),
      });
      return contactResponse(request, sent, 200);
    } catch (error) {
      console.error('Contactformulier: verzending mislukt', error?.code || error?.name);
      return contactResponse(request, unavailable, 503);
    }
  },
};
