using System.Numerics;

namespace ECGViewer.Api.Dsp;

/// <summary>Tipos de filtro digital soportados (RF-10).</summary>
public enum FilterType
{
    LowPass,
    HighPass,
    BandPass,
    Notch
}

/// <summary>
/// Filtrado digital de la señal ECG en el dominio de la frecuencia usando FftSharp (RF-10).
/// La señal se transforma con FFT, se anulan los bins fuera (o dentro, para notch) de la
/// banda pedida y se reconstruye con la FFT inversa. La operación es no destructiva: recibe
/// una copia y devuelve un arreglo nuevo, sin tocar la señal original (política del PRD).
/// </summary>
public static class EcgFilter
{
    /// <summary>
    /// Aplica el filtro indicado y devuelve una señal nueva del mismo largo que la entrada.
    /// </summary>
    /// <param name="signal">Muestras de amplitud (mV).</param>
    /// <param name="sampleRateHz">Frecuencia de muestreo en Hz (derivada del eje temporal).</param>
    /// <param name="type">Tipo de filtro.</param>
    /// <param name="lowHz">Frecuencia de corte inferior (Hz). Requerida salvo en pasa-bajo.</param>
    /// <param name="highHz">Frecuencia de corte superior (Hz). Requerida salvo en pasa-alto.</param>
    public static double[] Apply(double[] signal, double sampleRateHz, FilterType type, double? lowHz, double? highHz)
    {
        ArgumentNullException.ThrowIfNull(signal);
        if (signal.Length < 2)
            throw new ArgumentException("La señal debe tener al menos 2 muestras.", nameof(signal));
        if (sampleRateHz <= 0 || double.IsNaN(sampleRateHz) || double.IsInfinity(sampleRateHz))
            throw new ArgumentException("La frecuencia de muestreo debe ser positiva y finita.", nameof(sampleRateHz));

        ValidateCutoffs(type, sampleRateHz, lowHz, highHz);

        int n = signal.Length;
        int padded = NextPowerOfTwo(n);

        // Zero-padding hasta potencia de 2 (requisito de la FFT radix-2 de FftSharp).
        double[] buffer = new double[padded];
        Array.Copy(signal, buffer, n);

        Complex[] spectrum = FftSharp.FFT.Forward(buffer);

        for (int i = 0; i < padded; i++)
        {
            // Frecuencia (en Hz) asociada al bin i; simétrica respecto de padded/2, de modo
            // que anular el bin i y el bin (padded-i) por igual mantiene la simetría conjugada
            // y garantiza una señal reconstruida real.
            double binFreq = Math.Min(i, padded - i) * sampleRateHz / padded;
            if (!KeepBin(type, binFreq, lowHz, highHz))
                spectrum[i] = Complex.Zero;
        }

        FftSharp.FFT.Inverse(spectrum);

        double[] result = new double[n];
        for (int i = 0; i < n; i++)
            result[i] = spectrum[i].Real;
        return result;
    }

    private static bool KeepBin(FilterType type, double freq, double? lowHz, double? highHz) => type switch
    {
        FilterType.LowPass => freq <= highHz!.Value,
        FilterType.HighPass => freq >= lowHz!.Value,
        FilterType.BandPass => freq >= lowHz!.Value && freq <= highHz!.Value,
        FilterType.Notch => !(freq >= lowHz!.Value && freq <= highHz!.Value),
        _ => true
    };

    private static void ValidateCutoffs(FilterType type, double sampleRateHz, double? lowHz, double? highHz)
    {
        double nyquist = sampleRateHz / 2.0;

        switch (type)
        {
            case FilterType.LowPass:
                RequirePositiveBelowNyquist(highHz, nyquist, "frecuencia de corte superior");
                break;
            case FilterType.HighPass:
                RequirePositiveBelowNyquist(lowHz, nyquist, "frecuencia de corte inferior");
                break;
            case FilterType.BandPass:
            case FilterType.Notch:
                RequirePositiveBelowNyquist(lowHz, nyquist, "frecuencia de corte inferior");
                RequirePositiveBelowNyquist(highHz, nyquist, "frecuencia de corte superior");
                if (lowHz!.Value >= highHz!.Value)
                    throw new ArgumentException("La frecuencia inferior debe ser menor que la superior.");
                break;
        }
    }

    private static void RequirePositiveBelowNyquist(double? value, double nyquist, string label)
    {
        if (value is null)
            throw new ArgumentException($"Falta la {label}.");
        if (value.Value <= 0)
            throw new ArgumentException($"La {label} debe ser positiva.");
        if (value.Value >= nyquist)
            throw new ArgumentException($"La {label} debe ser menor que la frecuencia de Nyquist ({nyquist:0.##} Hz).");
    }

    private static int NextPowerOfTwo(int n)
    {
        int p = 1;
        while (p < n) p <<= 1;
        return p;
    }
}
