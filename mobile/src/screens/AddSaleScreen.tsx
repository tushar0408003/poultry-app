import { useState } from 'react';
import { errorMessage } from '../api/client';
import { salesApi } from '../api/endpoints';
import { useCreateSale } from '../api/hooks';
import { useToast } from '../components/Toast';
import { Banner } from '../components/ui';
import { SaleForm } from '../forms/SaleForm';
import { SaleFormValues, toSaleInput } from '../forms/saleSchema';
import { todayString } from '../utils/dates';
import { formatINR, paiseToINR, saleDuePaise } from '../utils/money';

const empty = (): SaleFormValues => ({
  customer: null,
  saleDate: todayString(),
  weight: '',
  totalAmount: '',
  cashReceived: '',
  onlineReceived: '',
  onlineReference: '',
  notes: '',
  laterPaymentsPaise: 0,
});

export function AddSaleScreen() {
  const createSale = useCreateSale();
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  const onSubmit = async (values: SaleFormValues): Promise<boolean> => {
    setError(null);
    try {
      const sale = await createSale.mutateAsync(toSaleInput(values));
      toast({
        message:
          `Saved: ${formatINR(sale.totalAmount)} to ${sale.customer?.ownerName ?? 'customer'}` +
          (saleDuePaise(sale) > 0 ? ` · Due ${paiseToINR(saleDuePaise(sale))}` : ' · Fully paid'),
        undo: () => salesApi.remove(sale.id),
      });
      return true;
    } catch (e) {
      // The form keeps what was typed, so the user only has to tap Save again.
      setError(errorMessage(e));
      return false;
    }
  };

  return (
    <SaleForm
        header={error && <Banner tone="error" message={error} />}
        defaultValues={empty()}
        onSubmit={onSubmit}
        submitLabel="Save sale"
        // Keep the date so the next sale is quicker.
        resetAfterSubmit={(v) => ({ ...empty(), saleDate: v.saleDate })}
      />
  );
}
