using ClosedXML.Excel;
using ECGViewer.Api.Excel;
using ECGViewer.Api.Signals;

namespace ECGViewer.Tests;

public class EcgExcelTests
{
    [Fact]
    public void Export_luego_import_conserva_tiempo_y_valor()
    {
        var time = new[] { 0.0, 0.004, 0.008, 0.012 };
        var value = new[] { -0.1, 0.35, 1.2, -0.05 };

        var bytes = EcgExcel.Export(new EcgSignal(time, value));
        using var ms = new MemoryStream(bytes);
        var back = EcgExcel.Import(ms);

        Assert.Equal(time, back.Time);
        Assert.Equal(value, back.Value);
    }

    [Fact]
    public void Import_rechaza_multicanal()
    {
        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("ECG");
        ws.Cell(1, 1).Value = "tiempo_s";
        ws.Cell(1, 2).Value = "canal1";
        ws.Cell(1, 3).Value = "canal2"; // tercera columna → multicanal
        ws.Cell(2, 1).Value = 0.0;
        ws.Cell(2, 2).Value = 1.0;
        ws.Cell(2, 3).Value = 2.0;
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        ms.Position = 0;

        var ex = Assert.Throws<SignalFormatException>(() => EcgExcel.Import(ms));
        Assert.Contains("canal", ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Import_rechaza_valores_no_numericos()
    {
        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("ECG");
        ws.Cell(1, 1).Value = "tiempo_s";
        ws.Cell(1, 2).Value = "valor_mV";
        ws.Cell(2, 1).Value = 0.0;
        ws.Cell(2, 2).Value = "no-es-numero";
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        ms.Position = 0;

        Assert.Throws<SignalFormatException>(() => EcgExcel.Import(ms));
    }

    [Fact]
    public void Import_rechaza_archivo_no_xlsx()
    {
        using var ms = new MemoryStream("esto no es un xlsx"u8.ToArray());
        Assert.Throws<SignalFormatException>(() => EcgExcel.Import(ms));
    }
}
