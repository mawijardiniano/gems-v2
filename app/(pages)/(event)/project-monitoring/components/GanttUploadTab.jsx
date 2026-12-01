"use client";

import { useRef, useState } from "react";
import { FaDownload, FaUpload } from "react-icons/fa";
import Button from "@/components/ui/Button";
import {
  parseCsvTable,
  parseGanttTable,
  GANTT_TEMPLATE_CSV,
} from "@/data/lib/ganttParse";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

/**
 * Compact drag-and-drop CSV uploader. A file that parses is handed to
 * onParsed({ file, rows }) for review; nothing is applied here. Parse errors
 * stay in place under the drop zone.
 */
export default function GanttUploadTab({ onParsed }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");

  const handleFile = async (selected) => {
    if (!selected) return;
    setError("");

    if (!/\.csv$/i.test(selected.name)) {
      setError(
        "Only CSV files are supported for now. Download the template, fill it in, and save it as .csv.",
      );
      return;
    }
    if (selected.size > MAX_FILE_SIZE) {
      setError("File is too large (max 5MB).");
      return;
    }

    const text = await selected.text();
    const result = parseGanttTable(parseCsvTable(text));
    if (result.error) {
      setError(result.error);
      return;
    }
    onParsed({ file: selected, rows: result.rows });
  };

  const downloadTemplate = () => {
    const blob = new Blob([GANTT_TEMPLATE_CSV], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "Project_GanttChart_Template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFile(e.dataTransfer.files?.[0]);
        }}
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-dashed px-4 py-3 transition-colors ${
          dragging
            ? "border-secondary-400 bg-secondary-50"
            : "border-line-strong bg-subtle"
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <FaUpload className="text-fg-muted" size={18} />
          <p className="text-sm text-fg-4">Drag a CSV file here or</p>
          <Button
            variant="secondary"
            onClick={() => inputRef.current?.click()}
            className="rounded-lg px-3 py-1.5 text-xs"
          >
            Choose File
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              handleFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        <button
          type="button"
          onClick={downloadTemplate}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary-700 hover:underline"
        >
          <FaDownload size={11} />
          Download Template
        </button>
      </div>

      {error && (
        <p className="rounded-lg border border-danger-border bg-danger-subtle px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
