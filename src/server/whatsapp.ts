/**
 * WhatsApp seam for password-reset codes. Deliberately **no real WhatsApp
 * delivery here**: the actual WhatsApp messaging layer (Meta Cloud API, templates,
 * credentials) is the separate, still-pending PR #8 ("whatsapp-booking"). When
 * that lands, it plugs a real sender into {@link whatsAppFromEnv} — the service
 * only needs `{ available, send }`.
 *
 * Until then:
 * - outside production → a **dev outbox**: messages are kept in memory (read at
 *   `GET /api/dev/outbox`) and logged to the server console, so the reset flow
 *   can be tested end to end on localhost;
 * - in production → `available: false`; the reset form tells customers to
 *   contact the club on WhatsApp.
 */

export interface WhatsAppMessage {
  /** Recipient phone, `03XXXXXXXXX`. */
  to: string;
  text: string;
  /** Hint for a template-based sender (e.g. an authentication template): name + body params. */
  template?: { name: string; params: string[]; copyCode?: string };
}

export interface WhatsAppSender {
  /** "outbox" (dev), "off" (production until real WhatsApp delivery lands), or a real sender's own mode. */
  readonly mode: string;
  readonly available: boolean;
  send(msg: WhatsAppMessage): Promise<void>;
}

export interface OutboxEntry {
  at: string;
  to: string;
  text: string;
}

// Survives Next dev hot reloads (module state would be reset).
const g = globalThis as unknown as { __smashersOutbox?: OutboxEntry[] };
function outbox(): OutboxEntry[] {
  g.__smashersOutbox ??= [];
  return g.__smashersOutbox;
}

/** Latest dev-outbox messages, newest first (dev only). */
export function readOutbox(): OutboxEntry[] {
  return [...outbox()].reverse();
}

export function createOutboxSender(): WhatsAppSender {
  return {
    mode: "outbox",
    available: true,
    async send({ to, text }) {
      const box = outbox();
      box.push({ at: new Date().toISOString(), to, text });
      if (box.length > 50) box.splice(0, box.length - 50);
      console.info(`[whatsapp:outbox] to ${to}: ${text}`);
    },
  };
}

const off: WhatsAppSender = {
  mode: "off",
  available: false,
  async send() {
    throw new Error("WhatsApp is not configured");
  },
};

/**
 * The sender for this environment: the dev outbox locally, "off" in production.
 * Real WhatsApp delivery is wired in here by the WhatsApp PR (#8) once merged.
 */
export function whatsAppFromEnv(env: NodeJS.ProcessEnv = process.env): WhatsAppSender {
  return env.NODE_ENV === "production" ? off : createOutboxSender();
}
