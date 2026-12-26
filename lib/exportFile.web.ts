export interface ExportFilePayload {
  content: string;
  filename: string;
  mimeType: string;
}

/** Triggers a direct browser file download on web. */
export async function deliverExportFile({ content, filename, mimeType }: ExportFilePayload): Promise<boolean> {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
