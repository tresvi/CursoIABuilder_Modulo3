import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import App from './App';

afterEach(cleanup);

describe('App (smoke)', () => {
  it('monta y muestra el estado vacío con las herramientas', () => {
    render(<App />);
    // Libre acceso: entra directo al visor, sin pantalla de login.
    expect(screen.getByText('ECGViewer')).toBeTruthy();
    expect(screen.getByText(/Cargá un archivo CSV o XLSX/i)).toBeTruthy();
    // Las cuatro herramientas están presentes.
    for (const label of ['Marcar', 'Zoom', 'Regla', 'Recorte']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
  });

  it('no muestra ningún control de inicio de sesión', () => {
    render(<App />);
    expect(screen.queryByText(/Iniciar sesión/i)).toBeNull();
    expect(screen.queryByText(/Salir/i)).toBeNull();
  });
});
