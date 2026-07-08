using ECGViewer.Api.Dsp;

namespace ECGViewer.Tests;

public class EcgFilterTests
{
    private const double Fs = 256.0;   // Hz
    private const int N = 1024;        // potencia de 2 → sin padding, resultados limpios

    private static double[] Sine(double freqHz, double amplitude = 1.0)
    {
        var s = new double[N];
        for (int i = 0; i < N; i++)
            s[i] = amplitude * Math.Sin(2 * Math.PI * freqHz * i / Fs);
        return s;
    }

    private static double Rms(double[] x)
    {
        double sum = 0;
        foreach (var v in x) sum += v * v;
        return Math.Sqrt(sum / x.Length);
    }

    [Fact]
    public void LowPass_atenua_componente_de_alta_frecuencia()
    {
        // Señal a 50 Hz; pasa-bajo con corte en 20 Hz debe atenuarla fuertemente.
        var signal = Sine(50);
        var filtered = EcgFilter.Apply(signal, Fs, FilterType.LowPass, lowHz: null, highHz: 20);
        Assert.True(Rms(filtered) < 0.05 * Rms(signal), $"RMS filtrado={Rms(filtered):0.###}");
    }

    [Fact]
    public void LowPass_conserva_componente_de_baja_frecuencia()
    {
        var signal = Sine(5);
        var filtered = EcgFilter.Apply(signal, Fs, FilterType.LowPass, lowHz: null, highHz: 20);
        Assert.True(Rms(filtered) > 0.9 * Rms(signal), $"RMS filtrado={Rms(filtered):0.###}");
    }

    [Fact]
    public void HighPass_atenua_baja_y_conserva_alta()
    {
        var low = Sine(3);
        var high = Sine(60);
        var filteredLow = EcgFilter.Apply(low, Fs, FilterType.HighPass, lowHz: 20, highHz: null);
        var filteredHigh = EcgFilter.Apply(high, Fs, FilterType.HighPass, lowHz: 20, highHz: null);
        Assert.True(Rms(filteredLow) < 0.05 * Rms(low));
        Assert.True(Rms(filteredHigh) > 0.9 * Rms(high));
    }

    [Fact]
    public void BandPass_conserva_dentro_y_atenua_fuera()
    {
        var inBand = Sine(15);
        var outBand = Sine(70);
        var fIn = EcgFilter.Apply(inBand, Fs, FilterType.BandPass, lowHz: 5, highHz: 30);
        var fOut = EcgFilter.Apply(outBand, Fs, FilterType.BandPass, lowHz: 5, highHz: 30);
        Assert.True(Rms(fIn) > 0.9 * Rms(inBand));
        Assert.True(Rms(fOut) < 0.05 * Rms(outBand));
    }

    [Fact]
    public void Notch_elimina_la_banda_de_interferencia()
    {
        // Interferencia de línea a 50 Hz sobre una señal útil a 8 Hz.
        var clean = Sine(8);
        var noisy = new double[N];
        var interference = Sine(50);
        for (int i = 0; i < N; i++) noisy[i] = clean[i] + interference[i];

        var filtered = EcgFilter.Apply(noisy, Fs, FilterType.Notch, lowHz: 48, highHz: 52);

        // Tras el notch la señal debe parecerse a la limpia (error RMS pequeño).
        double err = 0;
        for (int i = 0; i < N; i++) err += Math.Pow(filtered[i] - clean[i], 2);
        err = Math.Sqrt(err / N);
        Assert.True(err < 0.05, $"error RMS={err:0.###}");
    }

    [Fact]
    public void No_muta_la_senal_original()
    {
        var signal = Sine(50);
        var copy = (double[])signal.Clone();
        _ = EcgFilter.Apply(signal, Fs, FilterType.LowPass, lowHz: null, highHz: 20);
        Assert.Equal(copy, signal);
    }

    [Theory]
    [InlineData(FilterType.LowPass, null, null)]        // falta corte superior
    [InlineData(FilterType.HighPass, null, null)]       // falta corte inferior
    [InlineData(FilterType.BandPass, 30.0, 10.0)]       // inferior >= superior
    public void Parametros_invalidos_lanzan(FilterType type, double? low, double? high)
    {
        Assert.Throws<ArgumentException>(() =>
            EcgFilter.Apply(Sine(10), Fs, type, low, high));
    }

    [Fact]
    public void Corte_por_encima_de_nyquist_lanza()
    {
        Assert.Throws<ArgumentException>(() =>
            EcgFilter.Apply(Sine(10), Fs, FilterType.LowPass, lowHz: null, highHz: 200));
    }

    [Fact]
    public void Longitud_no_potencia_de_dos_se_procesa_igual()
    {
        var signal = new double[1000];
        for (int i = 0; i < signal.Length; i++)
            signal[i] = Math.Sin(2 * Math.PI * 5 * i / Fs);
        var filtered = EcgFilter.Apply(signal, Fs, FilterType.LowPass, lowHz: null, highHz: 20);
        Assert.Equal(signal.Length, filtered.Length);
    }
}
