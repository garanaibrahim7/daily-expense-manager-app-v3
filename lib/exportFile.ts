import { Share } from "react-native";

export interface ExportFilePayload {
  content: string;
  filename: string;
  mimeType: string;
}

/** Shares the exported CSV/JSON payload through the native OS share sheet. */
export async function deliverExportFile({ content, filename }: ExportFilePayload): Promise<boolean> {
  const result = await Share.share({
    title: filename,
    message: content,
  });
  return result.action !== Share.dismissedAction;
}
