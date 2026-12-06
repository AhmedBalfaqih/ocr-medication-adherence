'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MedicineForm } from '@/features/medicines/medicine-form';
import { api } from '@/lib/api';

// FR5 UIR2 Add a medicine by typing its details and its first dose time (UC3)
export default function NewMedicinePage() {
  const router = useRouter();
  const [saved, setSaved] = useState(false);

  // An error here goes back to the form, which shows it by the button
  async function handleSave(values) {
    await api('/medicines', { method: 'POST', body: values });
    // The button stays off while the list loads, so a second press saves nothing
    setSaved(true);
    // UC3 the new medicine shows in the patient's list
    router.replace('/medicines');
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-medium">Add a medicine</h1>
      <MedicineForm
        withDoseTime
        submitLabel="Save medicine"
        onSubmit={handleSave}
        disabled={saved}
      />
    </div>
  );
}
