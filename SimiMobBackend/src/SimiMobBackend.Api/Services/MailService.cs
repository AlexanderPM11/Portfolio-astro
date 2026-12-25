using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Options;
using SimiMobBackend.Api.Validation;

namespace SimiMobBackend.Api.Services;

public record MailData(IReadOnlyList<string> To, string Subject, string Body, string? ReplyTo = null);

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
        message.Body = new TextPart("plain") { Text = mail.Body };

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

    public static MailData Visit(IReadOnlyList<string> owners, VisitRequest visit) => new(
        owners,
        "Nueva Visita Detectada",
        string.Join('\n',
            $"Se ha detectado una nueva visita en la página \"{visit.Page}\".",
            "",
            $"IP: {visit.Ip}",
            $"País: {visit.Country}",
            $"Región: {visit.Region}",
            $"Ciudad: {visit.City}",
            $"Navegador: {visit.UserAgent}",
            $"Idioma: {visit.Language}",
            $"Hora: {visit.Time}"));
}
