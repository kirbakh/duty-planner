import { Download, FileJson, FileSpreadsheet, Moon, Printer, RotateCcw, Sun, Upload } from "lucide-react";
import type { RefObject } from "react";
import type { Theme } from "@/hooks/useThemePreference";

type AppHeaderProps = {
  theme: Theme;
  excelInputRef: RefObject<HTMLInputElement | null>;
  jsonInputRef: RefObject<HTMLInputElement | null>;
  onExcelImport: (file: File) => void;
  onJsonImport: (file: File) => void;
  onExcelExport: () => void;
  onJsonExport: () => void;
  onPdfExport: () => void;
  onReset: () => void;
  onThemeToggle: () => void;
};

export function AppHeader(props: AppHeaderProps) {
  const {
    theme,
    excelInputRef,
    jsonInputRef,
    onExcelImport,
    onJsonImport,
    onExcelExport,
    onJsonExport,
    onPdfExport,
    onReset,
    onThemeToggle
  } = props;

  return (
    <header className="hero">
      <div className="hero-copy">
        <p className="eyebrow">Локальный планировщик · Excel · JSON · PDF</p>
        <h1>График нарядов СОЧ/ППО</h1>
        <p>Быстро распределяйте дежурства, отслеживайте нагрузку и готовьте график к печати без лишних ручных правок.</p>
      </div>
      <div className="hero-actions no-print">
        <div className="action-group">
          <span>Загрузка</span>
          <button onClick={() => excelInputRef.current?.click()}>
            <Upload size={18} />
            Импорт Excel
          </button>
          <button className="secondary" onClick={() => jsonInputRef.current?.click()}>
            <FileJson size={18} />
            Импорт JSON
          </button>
        </div>
        <div className="action-group">
          <span>Выгрузка</span>
          <button onClick={onExcelExport}>
            <FileSpreadsheet size={18} />
            Скачать Excel
          </button>
          <button className="secondary" onClick={onJsonExport}>
            <Download size={18} />
            Скачать JSON
          </button>
          <button className="secondary" onClick={onPdfExport}>
            <Printer size={18} />
            Скачать PDF
          </button>
        </div>
        <div className="action-group compact">
          <span>Действия</span>
          <button className="secondary theme-toggle" aria-pressed={theme === "dark"} onClick={onThemeToggle}>
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            {theme === "dark" ? "Светлая тема" : "Тёмная тема"}
          </button>
          <button className="ghost" onClick={onReset}>
            <RotateCcw size={18} />
            Сбросить
          </button>
        </div>
      </div>
      <input ref={excelInputRef} className="hidden" type="file" accept=".xlsx,.xls" onChange={(event) => event.target.files?.[0] && onExcelImport(event.target.files[0])} />
      <input ref={jsonInputRef} className="hidden" type="file" accept=".json" onChange={(event) => event.target.files?.[0] && onJsonImport(event.target.files[0])} />
    </header>
  );
}
