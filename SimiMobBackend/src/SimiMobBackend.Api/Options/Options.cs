namespace SimiMobBackend.Api.Options;

/// <summary>Mail server (section "Smtp"). The credentials only ever come from the environment.</summary>
public class SmtpOptions
{
    public string Host { get; set; } = "";
    public int Port { get; set; } = 587;
    /// <summary>True = implicit TLS (port 465). False = STARTTLS (port 587), which is required.</summary>
    public bool UseSsl { get; set; }
    public string Username { get; set; } = "";
    public string Password { get; set; } = "";
    public string FromAddress { get; set; } = "";
    public string FromName { get; set; } = "Alexander Polanco";
    /// <summary>Comma separated list of the owner mailboxes (inquiries and visit notices go here).</summary>
    public string AdminEmails { get; set; } = "";

    public IReadOnlyList<string> AdminList =>
        AdminEmails.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    public string EffectiveFromAddress => string.IsNullOrWhiteSpace(FromAddress) ? Username.Trim() : FromAddress.Trim();

    public bool IsComplete =>
        !string.IsNullOrWhiteSpace(Host) && !string.IsNullOrWhiteSpace(Username) && !string.IsNullOrEmpty(Password)
        && !string.IsNullOrWhiteSpace(EffectiveFromAddress) && AdminList.Count > 0;
}

/// <summary>Administrator created at start-up (section "PortalAdmin").</summary>
public class PortalAdminOptions
{
    public string Email { get; set; } = "";
    public string Password { get; set; } = "";
}

/// <summary>Public facts used inside mails (section "Site").</summary>
public class SiteOptions
{
    /// <summary>Fixed public URL: reset links never take their host from request headers.</summary>
    public string Url { get; set; } = "https://apolanco.com";
}

public class ChatOptions
{
    public string N8nWebhookUrl { get; set; } = "";
}

public class StorageOptions
{
    /// <summary>Folder (a Docker volume in production) for avatars, covers and course material.</summary>
    public string Path { get; set; } = "data/uploads";
}

/// <summary>Visit notices (section "Visit").</summary>
public class VisitOptions
{
    /// <summary>Comma separated IPs that never trigger a notice (the owner's own connections).</summary>
    public string IgnoredIps { get; set; } = "";

    public bool IsIgnored(string? ip) =>
        !string.IsNullOrWhiteSpace(ip) && IgnoredIps.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Contains(ip.Trim());
}
