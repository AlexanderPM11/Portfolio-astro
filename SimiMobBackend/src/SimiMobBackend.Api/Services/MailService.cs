using System.Net;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Options;
using SimiMobBackend.Api.Validation;

namespace SimiMobBackend.Api.Services;

public record MailData(IReadOnlyList<string> To, string Subject, string Body, string? ReplyTo = null, string? Html = null);

/// <summary>Sends plain-text mail. The API depends on this interface, so tests can capture mails instead of sending them.</summary>
public interface IMailSender
{
    /// <summary>False when the SMTP settings are incomplete (the endpoints answer 503 instead of failing later).</summary>
    bool IsConfigured { get; }

    /// <summary>Owner mailboxes (inquiries and visit notices).</summary>
    IReadOnlyList<string> AdminRecipients { get; }

    Task SendAsync(MailData mail, CancellationToken ct = default);
}

public class SmtpMailSender(IOptions<SmtpOptions> options) : IMailSender
{
    private readonly SmtpOptions _smtp = options.Value;

    public bool IsConfigured => _smtp.IsComplete;
    public IReadOnlyList<string> AdminRecipients => _smtp.AdminList;

    public async Task SendAsync(MailData mail, CancellationToken ct = default)
    {
        var message = new MimeMessage();
        message.From.Add(new MailboxAddress(Validators.CleanHeader(_smtp.FromName), _smtp.EffectiveFromAddress));
        foreach (var to in mail.To) message.To.Add(MailboxAddress.Parse(to));
        if (mail.ReplyTo is not null) message.ReplyTo.Add(MailboxAddress.Parse(mail.ReplyTo));
        message.Subject = Validators.CleanHeader(mail.Subject);
        // With an HTML version the mail is multipart/alternative: clients that cannot render HTML show the plain text.
        var body = new BodyBuilder { TextBody = mail.Body, HtmlBody = mail.Html };
        message.Body = body.ToMessageBody();

        using var client = new SmtpClient { Timeout = 15_000 };
        // Port 587 upgrades with STARTTLS (required); implicit TLS (465) only when explicitly asked.
        await client.ConnectAsync(_smtp.Host.Trim(), _smtp.Port,
            _smtp.UseSsl ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTls, ct);
        await client.AuthenticateAsync(_smtp.Username.Trim(), _smtp.Password, ct);
        await client.SendAsync(new SmtpSendRequest(message), ct);
        await client.DisconnectAsync(true, ct);
    }
}

/// <summary>Builds the three mails the site sends.</summary>
public static class MailComposer
{
    public static MailData Inquiry(IReadOnlyList<string> owners, InquiryRequest inquiry) => new(
        owners,
        // Replying goes straight to the visitor. Header values are free of line breaks.
        Validators.CleanHeader(inquiry.Subject!),
        string.Join('\n', $"Nombre: {inquiry.Name}", $"Correo de respuesta: {inquiry.Email}", "", inquiry.Message),
        inquiry.Email);

    /// <summary>Password recovery: goes to the account owner only, with a single-use link.</summary>
    public static MailData Reset(string to, string link, int minutes) => new(
        [to],
        "Recupera tu contrasena del portal de cursos",
        string.Join('\n',
            "Recibimos una solicitud para cambiar la contrasena de tu cuenta.",
            "",
            link,
            "",
            $"El enlace funciona una sola vez y vence en {minutes} minutos.",
            "Si no lo pediste, ignora este mensaje: tu contrasena sigue igual."));

    public static MailData Visit(IReadOnlyList<string> owners, VisitRequest visit)
    {
        var text = string.Join('\n',
            $"Se ha detectado una nueva visita en la página \"{visit.Page}\".",
            "",
            $"IP: {visit.Ip}",
            $"País: {visit.Country}",
            $"Región: {visit.Region}",
            $"Ciudad: {visit.City}",
            $"Navegador: {visit.UserAgent}",
            $"Idioma: {visit.Language}",
            $"Hora: {visit.Time}");
        return new MailData(owners, "Nueva Visita Detectada", text, Html: VisitHtml(visit));
    }

    // Every value comes from the visitor, so it is HTML-encoded. Inline styles only: mail clients drop <style>.
    private static string VisitHtml(VisitRequest v)
    {
        static string E(string? s) => WebUtility.HtmlEncode(s ?? "");
        static string Row(string label, string? value) =>
            $"<tr><td style=\"padding:10px 0;color:#94a3b8;font-size:13px;width:110px;vertical-align:top\">{label}</td>" +
            $"<td style=\"padding:10px 0;color:#e2e8f0;font-size:14px;word-break:break-word\">{E(value)}</td></tr>";

        var place = string.Join(", ", new[] { v.City, v.Region, v.Country }.Where(s => !string.IsNullOrWhiteSpace(s)));
        return $"""
            <!doctype html>
            <html lang="es"><body style="margin:0;padding:24px;background:#0b1020;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#111827;border-radius:16px;overflow:hidden;border:1px solid #1f2937">
                <tr><td style="padding:28px 28px 20px;background:linear-gradient(135deg,#7c3aed,#2563eb)">
                  <div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#ddd6fe">Portafolio · apolanco.com</div>
                  <div style="margin-top:6px;font-size:22px;font-weight:700;color:#ffffff">Nueva visita detectada</div>
                  <div style="margin-top:6px;font-size:14px;color:#e0e7ff">Página: <strong>{E(v.Page)}</strong></div>
                </td></tr>
                <tr><td style="padding:20px 28px 8px">
                  <div style="display:inline-block;padding:6px 12px;border-radius:999px;background:#1e293b;color:#c4b5fd;font-size:13px">📍 {E(place)}</div>
                </td></tr>
                <tr><td style="padding:8px 28px 24px">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #1f2937">
                    {Row("IP", v.Ip)}{Row("País", v.Country)}{Row("Región", v.Region)}{Row("Ciudad", v.City)}
                    {Row("Idioma", v.Language)}{Row("Hora", v.Time)}{Row("Navegador", v.UserAgent)}
                  </table>
                </td></tr>
                <tr><td style="padding:14px 28px;background:#0f172a;color:#64748b;font-size:12px;text-align:center">Aviso automático del portafolio</td></tr>
              </table>
            </body></html>
            """;
    }
}