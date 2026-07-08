namespace ECGViewer.Api.Dsp;

/// <summary>Pedido de filtrado enviado desde la pantalla principal (RF-10, AC-12).</summary>
public sealed record FilterRequest(
    double[] Signal,
    double SampleRateHz,
    string Type,
    double? LowHz,
    double? HighHz);

/// <summary>Señal filtrada devuelta al cliente.</summary>
public sealed record FilterResponse(double[] Signal);

public static class FilterTypeParser
{
    public static bool TryParse(string? raw, out FilterType type)
    {
        switch (raw?.Trim().ToLowerInvariant())
        {
            case "lowpass" or "pasabajo" or "pasa-bajo" or "low":
                type = FilterType.LowPass; return true;
            case "highpass" or "pasaalto" or "pasa-alto" or "high":
                type = FilterType.HighPass; return true;
            case "bandpass" or "pasabanda" or "pasa-banda" or "band":
                type = FilterType.BandPass; return true;
            case "notch" or "rechazabanda":
                type = FilterType.Notch; return true;
            default:
                type = default; return false;
        }
    }
}
