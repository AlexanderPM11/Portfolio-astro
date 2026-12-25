using System.Text.Json;
using Microsoft.Extensions.Options;
using SimiMobBackend.Api.Options;

namespace SimiMobBackend.Api.Services;

public enum ChatOutcome { Ok, NotConfigured, UpstreamFailed }

public record ChatResult(ChatOutcome Outcome, string? Reply = null);

/// <summary>Forwards a chat message to the n8n workflow. The URL comes from configuration only (no SSRF from user input).</summary>
public class ChatService(HttpClient http, IOptions<ChatOptions> options, ILogger<ChatService> logger)
{
    public async Task<ChatResult> AskAsync(string chatInput, string sessionId, CancellationToken ct = default)
    {
        var url = options.Value.N8nWebhookUrl;
        if (string.IsNullOrWhiteSpace(url))
        {
            logger.LogError("Chat: N8N_WEBHOOK_URL is not configured.");
            return new ChatResult(ChatOutcome.NotConfigured);
        }

        try
        {
            using var response = await http.PostAsJsonAsync(url, new { chatInput, sessionId }, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogError("Chat: n8n answered {Status}.", (int)response.StatusCode);
                return new ChatResult(ChatOutcome.UpstreamFailed);
            }

            using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var reply = Read(json.RootElement, "response") ?? Read(json.RootElement, "output") ?? "Sin respuesta.";
            return new ChatResult(ChatOutcome.Ok, reply);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            logger.LogError("Chat: could not reach n8n: {Message}", ex.Message);
            return new ChatResult(ChatOutcome.UpstreamFailed);
        }
    }

    private static string? Read(JsonElement root, string name) =>
        root.ValueKind == JsonValueKind.Object && root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String && v.GetString() is { Length: > 0 } s
            ? s
            : null;
}
