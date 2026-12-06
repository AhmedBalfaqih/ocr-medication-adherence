// FR4 UIR4 DR4 The medicine's details in large, clear type, before the patient edits them
export function MedicineDetails({ medicine }) {
  return (
    <dl className="flex flex-col gap-4">
      <div>
        <dt className="font-medium">Name</dt>
        <dd className="text-2xl font-bold wrap-break-word">{medicine.name}</dd>
      </div>
      <div>
        <dt className="font-medium">Dose</dt>
        <dd className="text-2xl wrap-break-word">{medicine.dosage}</dd>
      </div>
      <div>
        <dt className="font-medium">Notes</dt>
        {/* Notes keep the patient's own line breaks */}
        <dd className="wrap-break-word whitespace-pre-line">{medicine.notes || 'No notes'}</dd>
      </div>
    </dl>
  );
}
