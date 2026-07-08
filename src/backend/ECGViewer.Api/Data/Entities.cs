namespace ECGViewer.Api.Data;

/// <summary>Usuario registrado. La contraseña se guarda solo como hash (RNF-05).</summary>
public sealed class User
{
    public int Id { get; set; }
    public string Email { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Sesión activa asociada a un token. Expira tras 24 h de inactividad (RNF-06).</summary>
public sealed class Session
{
    public int Id { get; set; }
    public string Token { get; set; } = "";
    public int UserId { get; set; }
    public DateTime LastActivityUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// Estudio guardado por un usuario (señal + marcadores/filtros/recortes serializados).
/// Cada estudio pertenece a un único usuario y solo ese usuario puede verlo (RF-17, AC-20).
/// </summary>
public sealed class Study
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string Name { get; set; } = "";
    public string PayloadJson { get; set; } = "{}";
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}
