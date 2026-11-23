export const EMAIL_PAYLOAD_LIMIT_BYTES = 64 * 1024;
export const EMAIL_SUBJECT_MAX = 998;
export const EMAIL_EYEBROW_MAX = 80;
export const EMAIL_TITLE_MAX = 200;
export const EMAIL_MESSAGE_MAX = 12_000;

const ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const SUBJECT_BREAK = /[\r\n]/;
const HEADER_BREAK = /[\r\n\u0000-\u001f\u007f]/;
const payloadEncoder = new TextEncoder();

export type EmailVariables = {
  SUBJECT: string;
  EYEBROW: string;
  TITLE: string;
  MESSAGE: string;
  APP_NAME: string;
  APP_URL: string;
};

export type EmailMessage = {
  to: string;
  from: string;
  template: {
    id: string;
    variables: EmailVariables;
  };
};

export class EmailMessageError extends Error {
  constructor() {
    super("invalid_message");
    this.name = "EmailMessageError";
  }
}

function address(value: unknown): string {
  if (typeof value !== "string" || !ADDRESS.test(value)) throw new EmailMessageError();
  return value;
}

function senderMailbox(value: unknown): string {
  if (typeof value !== "string" || value.length > 256 || HEADER_BREAK.test(value)) throw new EmailMessageError();
  const match = /^(?:[A-Za-z0-9 ._-]{1,80} <([^<>]+)>|([^<>]+))$/.exec(value);
  const mailbox = match?.[1] ?? match?.[2];
  if (!mailbox || !ADDRESS.test(mailbox)) throw new EmailMessageError();
  return mailbox;
}

export function emailSenderDomain(value: unknown): string | null {
  try {
    const mailbox = senderMailbox(value);
    return mailbox.slice(mailbox.lastIndexOf("@") + 1).toLowerCase();
  } catch (error) {
    if (error instanceof EmailMessageError) return null;
    throw error;
  }
}

function sender(value: unknown): string {
  senderMailbox(value);
  return value as string;
}

function field(value: unknown, maximum: number, multiline = false): string {
  if (typeof value !== "string" || value.length === 0 || value.trim().length === 0 || value.length > maximum) {
    throw new EmailMessageError();
  }
  const normalized = multiline ? value.replace(/\r\n?/g, "\n") : value;
  if (multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(normalized) : HEADER_BREAK.test(normalized)) {
    throw new EmailMessageError();
  }
  return normalized;
}

function templateId(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(value)) throw new EmailMessageError();
  return value;
}

function appOrigin(value: unknown): string {
  if (typeof value !== "string") throw new EmailMessageError();
  const url = URL.parse(value);
  const local = url?.hostname === "127.0.0.1" || url?.hostname === "localhost";
  if (
    !url
    || (url.protocol !== "https:" && !(local && url.protocol === "http:"))
    || url.username
    || url.password
    || url.pathname !== "/"
    || url.search
    || url.hash
    || url.origin !== value
  ) {
    throw new EmailMessageError();
  }
  return value;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "\"": return "&quot;";
      default: return "&#39;";
    }
  });
}

export function buildEmailPayload(input: {
  to?: unknown;
  from?: unknown;
  templateId?: unknown;
  subject?: unknown;
  eyebrow?: unknown;
  title?: unknown;
  message?: unknown;
  appName?: unknown;
  appUrl?: unknown;
  cc?: unknown;
  bcc?: unknown;
  attachments?: unknown;
}): EmailMessage {
  if (input.cc != null || input.bcc != null || input.attachments != null) throw new EmailMessageError();

  const subject = field(input.subject, EMAIL_SUBJECT_MAX);
  if (SUBJECT_BREAK.test(subject)) throw new EmailMessageError();

  const origin = appOrigin(input.appUrl);
  const message: EmailMessage = {
    to: address(input.to),
    from: sender(input.from),
    template: {
      id: templateId(input.templateId),
      variables: {
        SUBJECT: subject,
        EYEBROW: escapeHtml(field(input.eyebrow, EMAIL_EYEBROW_MAX)),
        TITLE: escapeHtml(field(input.title, EMAIL_TITLE_MAX)),
        MESSAGE: escapeHtml(field(input.message, EMAIL_MESSAGE_MAX, true)),
        APP_NAME: escapeHtml(field(input.appName, EMAIL_TITLE_MAX)),
        APP_URL: escapeHtml(origin),
      },
    },
  };

  if (payloadEncoder.encode(JSON.stringify(message)).byteLength > EMAIL_PAYLOAD_LIMIT_BYTES) {
    throw new EmailMessageError();
  }
  return message;
}
