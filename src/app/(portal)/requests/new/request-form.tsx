'use client';

import { useState } from 'react';
import { ActionForm } from '@/components/action-form';
import { submitRequest } from '../actions';

type Product = { sku: string; name: string; unit: string };

export function RequestForm({ products }: { products: Product[] }) {
  const [rows, setRows] = useState([0]);
  const [nextId, setNextId] = useState(1);

  return (
    <ActionForm action={submitRequest} submit="Отправить заявку" className="card">
      <fieldset>
        <legend className="mb-3 font-semibold">Товары</legend>
        <div className="space-y-3">
          {rows.map((row, index) => (
            <div key={row} className="flex flex-wrap items-end gap-3">
              <div className="min-w-60 flex-1">
                <label className="label" htmlFor={`sku-${row}`}>
                  Товар {index + 1}
                </label>
                <select id={`sku-${row}`} name="sku" required defaultValue="" className="field">
                  <option value="" disabled>
                    Выберите товар
                  </option>
                  {products.map((product) => (
                    <option key={product.sku} value={product.sku}>
                      {product.name} ({product.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-32">
                <label className="label" htmlFor={`quantity-${row}`}>
                  Количество
                </label>
                <input
                  id={`quantity-${row}`}
                  name="quantity"
                  type="number"
                  min={1}
                  max={100000}
                  required
                  className="field"
                />
              </div>
              <button
                type="button"
                className="btn btn-danger"
                disabled={rows.length === 1}
                aria-label={`Удалить товар ${index + 1}`}
                onClick={() => setRows(rows.filter((id) => id !== row))}
              >
                Удалить
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-secondary mt-3"
          disabled={rows.length >= products.length}
          onClick={() => {
            setRows([...rows, nextId]);
            setNextId(nextId + 1);
          }}
        >
          Добавить товар
        </button>
      </fieldset>
      <label className="label mt-5" htmlFor="comment">
        Комментарий
      </label>
      <textarea id="comment" name="comment" rows={3} maxLength={2000} className="field mb-5" />
    </ActionForm>
  );
}
