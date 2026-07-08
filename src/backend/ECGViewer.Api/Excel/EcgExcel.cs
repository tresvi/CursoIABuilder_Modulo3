using ClosedXML.Excel;
using ECGViewer.Api.Signals;

namespace ECGViewer.Api.Excel;

/// <summary>
/// Import/export de señales ECG en formato Excel .xlsx (RF-12, RF-13, AC-14, AC-15).
///
/// Estructura esperada (misma semántica que el CSV): primera fila de encabezado con dos
/// columnas — tiempo (s) y valor (mV) — y a continuación una fila por muestra. Más de dos
/// columnas de datos se interpreta como multicanal y se rechaza (la app es de un solo canal).
/// </summary>
public static class EcgExcel
{
    private const string TimeHeader = "tiempo_s";
    private const string ValueHeader = "valor_mV";

    /// <summary>Genera un .xlsx válido que conserva tiempo y señal originales (AC-14).</summary>
    public static byte[] Export(EcgSignal signal)
    {
        ArgumentNullException.ThrowIfNull(signal);

        using var workbook = new XLWorkbook();
        var ws = workbook.Worksheets.Add("ECG");
        ws.Cell(1, 1).Value = TimeHeader;
        ws.Cell(1, 2).Value = ValueHeader;

        for (int i = 0; i < signal.Length; i++)
        {
            ws.Cell(i + 2, 1).Value = signal.Time[i];
            ws.Cell(i + 2, 2).Value = signal.Value[i];
        }

        using var ms = new MemoryStream();
        workbook.SaveAs(ms);
        return ms.ToArray();
    }

    /// <summary>
    /// Importa una señal desde un .xlsx con la estructura esperada. Lanza
    /// <see cref="SignalFormatException"/> si la estructura no es la esperada (AC-15) o si
    /// el archivo es multicanal (AC-03 aplicado a XLSX).
    /// </summary>
    public static EcgSignal Import(Stream xlsx)
    {
        ArgumentNullException.ThrowIfNull(xlsx);

        XLWorkbook workbook;
        try
        {
            workbook = new XLWorkbook(xlsx);
        }
        catch (Exception ex)
        {
            throw new SignalFormatException("El archivo no es un .xlsx válido: " + ex.Message);
        }

        using (workbook)
        {
            var ws = workbook.Worksheets.FirstOrDefault()
                ?? throw new SignalFormatException("El archivo no contiene ninguna hoja de cálculo.");

            var range = ws.RangeUsed();
            if (range is null)
                throw new SignalFormatException("La hoja está vacía.");

            int columns = range.ColumnCount();
            if (columns > 2)
                throw new SignalFormatException(
                    "El archivo parece multicanal (más de dos columnas). La aplicación solo admite un canal.");
            if (columns < 2)
                throw new SignalFormatException("Se esperan dos columnas: tiempo y valor.");

            var rows = range.RowsUsed().ToList();
            if (rows.Count < 2)
                throw new SignalFormatException("El archivo no contiene filas de datos.");

            // La primera fila es encabezado; se descarta. El resto deben ser numéricas.
            var time = new List<double>(rows.Count - 1);
            var value = new List<double>(rows.Count - 1);

            for (int r = 1; r < rows.Count; r++)
            {
                var row = rows[r];
                if (!TryReadNumber(row.Cell(1), out double t) || !TryReadNumber(row.Cell(2), out double v))
                    throw new SignalFormatException(
                        $"Valor no numérico en la fila {row.RowNumber()}.");
                time.Add(t);
                value.Add(v);
            }

            return new EcgSignal(time.ToArray(), value.ToArray());
        }
    }

    private static bool TryReadNumber(IXLCell cell, out double number)
    {
        if (cell.DataType == XLDataType.Number)
        {
            number = cell.GetDouble();
            return true;
        }
        return double.TryParse(
            cell.GetString(),
            System.Globalization.NumberStyles.Float,
            System.Globalization.CultureInfo.InvariantCulture,
            out number);
    }
}
