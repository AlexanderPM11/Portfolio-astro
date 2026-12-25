using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using SimiMobBackend.Api.Options;
using SimiMobBackend.Api.Data;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Services;
using SimiMobBackend.Api.Validation;

namespace SimiMobBackend.Api.Controllers;

/// <summary>Contact form. Public, so it is validated again here and rate limited per visitor and overall.</summary>
[Route("api/inquiries")]
[AllowAnonymous]
public class InquiriesController(IMailSender mail, RateLimitService limits, ILogger<InquiriesController> logger) : ApiControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Send([FromBody] InquiryRequest? body, CancellationToken ct)
    {
        if (!limits.TryAcquire(RateRules.InquiryIp, ClientKey) || !limits.TryAcquire(RateRules.InquiryOverall, "all"))
            return Error(429, "Demasiadas consultas. Intenta de nuevo más tarde.");

        var inquiry = Validators.Inquiry(body);
        if (inquiry is null) return Error(400, "Los datos de la consulta no son válidos.");

        if (!mail.IsConfigured)
        {
            logger.LogError("Inquiry: the SMTP configuration is incomplete.");
            return Error(503, "El envío no está disponible en este momento.");
        }

        try
        {
            await mail.SendAsync(MailComposer.Inquiry(mail.AdminRecipients, inquiry), ct);
            return Ok(new OkResponse());
        }
        catch (Exception ex)
        {
            // Only the error text: never the visitor's data or the credentials.
            logger.LogError("Inquiry: the mail could not be sent: {Message}", ex.Message);
            return Error(502, "No se pudo enviar la consulta.");
        }
    }
}

/// <summary>Visit notice for the owner. Same SMTP account as the inquiries.</summary>
[Route("api/visit")]
[AllowAnonymous]
public class VisitController(IMailSender mail, RateLimitService limits, IOptions<VisitOptions> options, ILogger<VisitController> logger) : ApiControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Notify([FromBody] VisitRequest? body, CancellationToken ct)
    {
        if (!limits.TryAcquire(RateRules.VisitIp, ClientKey) || !limits.TryAcquire(RateRules.VisitOverall, "all"))
            return Error(429, "Límite alcanzado.");

        var visit = Validators.Visit(body);
        if (visit is null) return Error(400, "Datos no válidos.");

        // The owner's own visits are acknowledged but never mailed.
        if (options.Value.IsIgnored(visit.Ip)) return Ok(new OkResponse());
        if (!mail.IsConfigured) return Error(503, "El envío no está disponible.");

        try
        {
            await mail.SendAsync(MailComposer.Visit(mail.AdminRecipients, visit), ct);
            return Ok(new OkResponse());
        }
        catch (Exception ex)
        {
            logger.LogError("Visit: the notice could not be sent: {Message}", ex.Message);
            return Error(502, "No se pudo enviar.");
        }
    }
}

/// <summary>Chat assistant: validated, rate limited and relayed to the n8n workflow.</summary>
[Route("api/chat")]
[AllowAnonymous]
public class ChatController(ChatService chat, RateLimitService limits) : ApiControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Ask([FromBody] ChatRequest? body, CancellationToken ct)
    {
        if (!limits.TryAcquire(RateRules.ChatIp, ClientKey) || !limits.TryAcquire(RateRules.ChatOverall, "all"))
            return Error(429, "Demasiados mensajes. Espera un minuto e inténtalo de nuevo.");

        var input = Validators.Chat(body);
        if (input is null) return Error(400, "El mensaje está vacío, es demasiado largo o no es válido.");

        var result = await chat.AskAsync(input.Value.ChatInput, input.Value.SessionId, ct);
        return result.Outcome switch
        {
            ChatOutcome.Ok => Ok(new ChatResponse(result.Reply!)),
            ChatOutcome.NotConfigured => Error(500, "El chat no está disponible en este momento."),
            _ => Error(502, "El asistente no respondió. Inténtalo de nuevo."),
        };
    }
}

/// <summary>Liveness/readiness for Docker: 200 only when the database answers.</summary>
[ApiExplorerSettings(IgnoreApi = true)]
[AllowAnonymous]
public class HealthController(AppDbContext db) : ApiControllerBase
{
    [HttpGet("/healthz")]
    public async Task<IActionResult> Get(CancellationToken ct) =>
        await db.Database.CanConnectAsync(ct) ? Ok(new { status = "ok" }) : StatusCode(503, new { status = "database unavailable" });
}
