import type { Ticket, TicketMessage } from '@/lib/types';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Builds a self-contained HTML transcript and triggers a browser download. */
export function downloadTranscript(ticket: Ticket, messages: TicketMessage[]) {
  const rows = messages.map((m) => `<div class="m ${m.sender_type}"><div class="h"><b>${esc(m.sender_name)}</b> <span class="b">${m.sender_type}</span><time>${esc(new Date(m.created_at).toLocaleString('en-GB'))}</time></div><div>${esc(m.content).replace(/\n/g, '<br>')}</div>${m.attachment_url ? '<i>[image attachment]</i>' : ''}</div>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Ticket #${ticket.ticket_number}</title><style>body{background:#0B0D13;color:#e4e4e7;font:14px/1.5 system-ui;max-width:820px;margin:32px auto;padding:0 16px}h1{color:#FBBF24}.m{border:1px solid #2A2E3B;background:#151822;border-radius:10px;padding:10px 14px;margin:8px 0}.b{font-size:11px;color:#06B6D4;margin-left:6px}time{float:right;color:#71717a;font-size:12px}</style></head><body><h1>Dinar Pay — Ticket #${ticket.ticket_number}</h1><p>${esc(ticket.subject)}</p>${rows}</body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `dinarpay-ticket-${ticket.ticket_number}.html`;
  a.click();
  URL.revokeObjectURL(url);
}
