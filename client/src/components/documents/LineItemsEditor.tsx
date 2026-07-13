import { Plus, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

export interface LineItem {
  description: string;
  quantity: number;
  unitPrice: number;
}

interface LineItemsEditorProps {
  items: LineItem[];
  onChange: (items: LineItem[]) => void;
}

export function LineItemsEditor({ items, onChange }: LineItemsEditorProps) {
  function updateItem(index: number, patch: Partial<LineItem>) {
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function addItem() {
    onChange([...items, { description: '', quantity: 1, unitPrice: 0 }]);
  }

  function removeItem(index: number) {
    onChange(items.filter((_, i) => i !== index));
  }

  const subtotal = items.reduce((sum, i) => sum + Number(i.quantity || 0) * Number(i.unitPrice || 0), 0);

  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            placeholder="Description"
            value={item.description}
            onChange={(e) => updateItem(i, { description: e.target.value })}
            className="flex-1"
          />
          <Input
            type="number"
            min={1}
            placeholder="Qty"
            value={item.quantity}
            onChange={(e) => updateItem(i, { quantity: Number(e.target.value) })}
            className="w-20"
          />
          <Input
            type="number"
            min={0}
            placeholder="Unit price"
            value={item.unitPrice}
            onChange={(e) => updateItem(i, { unitPrice: Number(e.target.value) })}
            className="w-32"
          />
          <button
            type="button"
            onClick={() => removeItem(i)}
            disabled={items.length === 1}
            className="text-slate-500 hover:text-red-400 disabled:opacity-30"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}

      <div className="flex items-center justify-between pt-1">
        <Button type="button" variant="outline" onClick={addItem}>
          <Plus size={14} /> Add line item
        </Button>
        <p className="text-sm text-slate-400">
          Subtotal: <span className="text-slate-200">₹{subtotal.toLocaleString('en-IN')}</span>
        </p>
      </div>
    </div>
  );
}
