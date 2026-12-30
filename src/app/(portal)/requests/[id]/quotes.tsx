import { ActionForm } from '@/components/action-form';
import { Badge } from '@/components/badge';
import { formatDate, quoteStatus } from '@/lib/labels';
import { formatMoney, sumLines, toMoneyInput } from '@/lib/money';
import type { getRequest, ItemInsight } from '@/server/requests';
import { acceptQuoteAction, counterQuoteAction, declineQuoteAction, sendQuoteAction } from '../actions';

type RequestDetails = Awaited<ReturnType<typeof getRequest>>;
type Quote = RequestDetails['quotes'][number];

function PriceFields({
  request,
  defaults,
}: {
  request: RequestDetails;
  defaults: (item: RequestDetails['items'][number]) => number | undefined;
}) {
  return (
    <div className="space-y-3">
      {request.items.map((item) => {
        const cents = defaults(item);
        return (
          <div key={item.id} className="flex flex-wrap items-center gap-3">
            <label htmlFor={`price-${item.id}`} className="min-w-48 flex-1 text-sm">
              {item.name}
              <span className="text-slate-500">
                {' '}
                × {item.quantity} {item.unit}
              </span>
            </label>
            <input
              id={`price-${item.id}`}
              name={`price:${item.id}`}
              inputMode="decimal"
              required
              placeholder="Цена за единицу, ₽"
              defaultValue={cents ? toMoneyInput(cents) : ''}
              className="field w-44"
            />
          </div>
        );
      })}
    </div>
  );
}

export function SendQuote({
  request,
  insights,
}: {
  request: RequestDetails;
  insights?: Map<string, ItemInsight>;
}) {
  const latest = request.quotes[0];
  return (
    <section className="card">
      <h2 className="mb-1">{latest ? 'Новое предложение' : 'Коммерческое предложение'}</h2>
      <p className="mb-4 text-sm text-slate-600">
        {latest ? 'Подставлены цены, которые предложил клиент.' : 'Подставлены средние рыночные цены.'}
      </p>
      {/* key: после отправки версии поля заполняются заново */}
      <ActionForm
        key={latest?.id ?? 'first'}
        action={sendQuoteAction.bind(null, request.id)}
        submit="Отправить предложение"
      >
        <PriceFields
          request={request}
          defaults={(item) => {
            const previous = latest?.items.find((line) => line.requestItemId === item.id);
            return previous?.counterPriceCents ?? previous?.priceCents ?? insights?.get(item.sku)?.market?.avgCents;
          }}
        />
        <label className="label mt-4" htmlFor="validDays">
          Действует, дней
        </label>
        <input
          id="validDays"
          name="validDays"
          type="number"
          min={1}
          max={90}
          defaultValue={7}
          required
          className="field w-28"
        />
        <label className="label mt-4" htmlFor="quote-comment">
          Комментарий
        </label>
        <textarea id="quote-comment" name="comment" rows={2} maxLength={2000} className="field mb-4" />
      </ActionForm>
    </section>
  );
}

export function ClientReply({ request, quote }: { request: RequestDetails; quote: Quote }) {
  const expired = quote.validUntil < new Date();
  return (
    <section className="card border-amber-300">
      <h2 className="mb-1">Ваш ответ на предложение №{quote.version}</h2>
      <p className="mb-4 text-sm text-slate-600">
        {expired
          ? 'Срок предложения истёк. Предложите свою цену, и менеджер пришлёт новое.'
          : `Сумма ${formatMoney(total(request, quote))}, действует до ${formatDate(quote.validUntil)}.`}
      </p>
      <div className="mb-5 flex flex-wrap gap-3">
        {!expired && (
          <ActionForm action={acceptQuoteAction.bind(null, request.id, quote.id)} submit="Принять" />
        )}
        <ActionForm
          action={declineQuoteAction.bind(null, request.id, quote.id)}
          submit="Отклонить"
          variant="btn-danger"
        />
      </div>
      <details>
        <summary className="link cursor-pointer text-sm">Предложить свою цену</summary>
        <ActionForm
          action={counterQuoteAction.bind(null, request.id, quote.id)}
          submit="Отправить свою цену"
          variant="btn-secondary"
          className="mt-4"
        >
          <PriceFields
            request={request}
            defaults={(item) => quote.items.find((line) => line.requestItemId === item.id)?.priceCents}
          />
          <label className="label mt-4" htmlFor="reply">
            Комментарий
          </label>
          <textarea id="reply" name="reply" rows={2} maxLength={2000} className="field mb-4" />
        </ActionForm>
      </details>
    </section>
  );
}

const total = (request: RequestDetails, quote: Quote) =>
  sumLines(
    quote.items.map((line) => ({
      priceCents: line.priceCents,
      quantity: request.items.find((item) => item.id === line.requestItemId)?.quantity ?? 0,
    })),
  );

export function QuoteHistory({ request }: { request: RequestDetails }) {
  if (request.quotes.length === 0) return null;
  return (
    <section className="card">
      <h2 className="mb-4">Предложения</h2>
      <div className="space-y-6">
        {request.quotes.map((quote) => {
          const hasCounter = quote.items.some((line) => line.counterPriceCents);
          return (
            <article key={quote.id}>
              <header className="mb-2 flex flex-wrap items-center gap-3 text-sm">
                <span className="font-medium">№{quote.version}</span>
                <Badge {...quoteStatus[quote.status]} />
                <span className="text-slate-500">
                  {quote.createdBy.name} · до {formatDate(quote.validUntil)}
                </span>
                <span className="ml-auto font-semibold">{formatMoney(total(request, quote))}</span>
              </header>
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Товар</th>
                      <th>Цена</th>
                      {hasCounter && <th>Цена клиента</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {request.items.map((item) => {
                      const line = quote.items.find((candidate) => candidate.requestItemId === item.id);
                      return (
                        <tr key={item.id}>
                          <td>{item.name}</td>
                          <td className="whitespace-nowrap">{line ? formatMoney(line.priceCents) : '—'}</td>
                          {hasCounter && (
                            <td className="whitespace-nowrap">
                              {line?.counterPriceCents ? formatMoney(line.counterPriceCents) : '—'}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {quote.comment && <p className="mt-2 text-sm whitespace-pre-line">Менеджер: {quote.comment}</p>}
              {quote.reply && <p className="mt-2 text-sm whitespace-pre-line">Клиент: {quote.reply}</p>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
