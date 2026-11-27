import nodemailer from "nodemailer";

// TODO(AD-21): move sending to the pg-boss worker once it exists; callers keep the same signature.
const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT),
  secure: process.env.SMTP_SECURE === "true",
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
});

export function invitationLink(token: string): string {
  return `${process.env.BETTER_AUTH_URL}/invite/${token}`;
}

export async function sendInvitationEmail(to: string, name: string, token: string): Promise<void> {
  const link = invitationLink(token);
  await transport.sendMail({
    from: process.env.MAIL_FROM,
    to,
    subject: "Eko-Kazanım Merkezi davetiniz",
    text: [
      `Merhaba ${name},`,
      "",
      "Eko-Kazanım Merkezi'ne davet edildiniz. Parolanızı belirlemek için bağlantıyı açın:",
      link,
      "",
      "Bağlantı 72 saat geçerlidir ve yalnız bir kez kullanılabilir.",
    ].join("\n"),
  });
}
