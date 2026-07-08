namespace ECGViewer.Api.Signals;

/// <summary>
/// Señal ECG de un solo canal: pares (tiempo en s, amplitud en mV) en orden temporal.
/// </summary>
public sealed record EcgSignal(double[] Time, double[] Value)
{
    public int Length => Time.Length;
}

/// <summary>Error de estructura al parsear un archivo (CSV/XLSX) — AC-02, AC-03, AC-15.</summary>
public sealed class SignalFormatException(string message) : Exception(message);
