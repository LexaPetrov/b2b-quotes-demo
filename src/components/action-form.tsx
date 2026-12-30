'use client';

import { startTransition, useActionState, useRef } from 'react';

export type ActionState = { error?: string };
export type FormAction = (state: ActionState, data: FormData) => Promise<ActionState>;

/** Форма с серверным действием: показывает ошибку и не даёт нажать кнопку дважды. */
export function ActionForm({
  action,
  submit,
  variant = '',
  children,
  className,
}: {
  action: FormAction;
  submit: string;
  variant?: '' | 'btn-secondary' | 'btn-danger';
  children?: React.ReactNode;
  className?: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(async (previous, data) => {
    const next = await action(previous, data);
    if (!next?.error) form.current?.reset();
    return next ?? {};
  }, {});

  return (
    <form
      ref={form}
      action={formAction}
      className={className}
      // React 19 очищает форму после любого ответа, даже если это ошибка.
      // Отправляем сами, чтобы введённое не пропало
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      {children}
      <button className={`btn ${variant}`} disabled={pending}>
        {pending ? 'Подождите…' : submit}
      </button>
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
    </form>
  );
}
