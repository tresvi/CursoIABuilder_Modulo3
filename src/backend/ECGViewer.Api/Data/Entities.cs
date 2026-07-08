namespace ECGViewer.Api.Data;

/// <summary>
/// Estudio guardado (señal + marcadores/filtros/recortes serializados). La aplicación es de
/// libre acceso: los estudios no están asociados a ningún usuario.
/// </summary>
public sealed class Study
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string PayloadJson { get; set; } = "{}";
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}
