export type EmailKind = "verification" | "password_reset";
export type EmailDeliveryMode = "webhook" | "dev-log" | "unconfigured";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  url: string;
  kind: EmailKind;
  rawToken: string;
}

export interface EmailSendResult {
  delivered: boolean;
  deliveryMode: EmailDeliveryMode;
}

export interface EmailSender {
  send(msg: EmailMessage): Promise<EmailSendResult>;
}

export interface MailerOptions {
  nodeEnv: "development" | "test" | "production";
  webhookUrl?: string;
  apiKey?: string;
  from?: string;
  log?: (msg: string) => void;
  /** Optional test sink to inspect dispatched dev-mode links without exposing tokens in HTTP responses. */
  devOutbox?: EmailMessage[];
}

export function createMailer(opts: MailerOptions): EmailSender {
  const log = opts.log ?? console.log;
  const from = opts.from ?? "no-reply@homecollab.local";

  return {
    async send(msg: EmailMessage): Promise<EmailSendResult> {
      if (opts.webhookUrl) {
        const res = await fetch(opts.webhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(opts.apiKey ? { Authorization: `Bearer ${opts.apiKey}` } : {}),
          },
          body: JSON.stringify({ from, to: msg.to, subject: msg.subject, text: msg.text }),
        });
        if (!res.ok) {
          throw new Error(`Email webhook failed with status ${res.status}`);
        }
        return { delivered: true, deliveryMode: "webhook" };
      }

      if (opts.nodeEnv !== "production") {
        opts.devOutbox?.push(msg);
        log(`[dev-mailer] ${msg.kind} link for ${msg.to}: ${msg.url}`);
        return { delivered: false, deliveryMode: "dev-log" };
      }

      log(`[mailer] No EMAIL_WEBHOOK_URL configured; ${msg.kind} email was not sent externally.`);
      return { delivered: false, deliveryMode: "unconfigured" };
    },
  };
}
