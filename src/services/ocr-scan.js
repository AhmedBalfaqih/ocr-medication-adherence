// Figure 5 OCRScan.confirmText() FR8 CIR5: the details the patient confirmed, beside the text read
export async function confirmText(tx, scanId, confirmedText) {
  await tx.oCRScan.update({
    where: { scanId },
    data: { confirmedText },
  });
}
