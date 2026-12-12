import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Infinity as InfinityIcon, Receipt, ShoppingBag } from 'lucide-react';
import { useApp, useLoad } from '../client';
import type { Transaction } from '../../shared/types';
import { date, Empty, Gem, Loading, Modal, PageTitle, Tabs, useTitle } from '../components/common';
import { Price } from '../components/Items';

export default function Wallet() {
  useTitle('Infinity Robux');
  const { state, mutate } = useApp();
  const { data, error } = useLoad<Transaction[]>(
    '/wallet',
    (state.notices[0]?.id ?? 0) + state.inventory.length,
  );
  const [tab, setTab] = useState('All');
  const [refund, setRefund] = useState<Transaction>();
  const earnings =
    data?.filter((t) => t.kind === 'sale' || t.kind === 'reversal').reduce((s, t) => s + t.amount, 0) ?? 0;
  const visible = data?.filter(
    (t) =>
      tab === 'All' ||
      (tab === 'Developer earnings'
        ? ['sale', 'reversal'].includes(t.kind)
        : t.kind === tab.toLowerCase().slice(0, -1)),
  );
  return (
    <>
      <PageTitle title="Infinity Robux">
        <Link className="btn primary" to="/marketplace">
          <ShoppingBag size={17} />
          Marketplace
        </Link>
      </PageTitle>
      <div className="wallet-head">
        <div className="panel balance-panel">
          <h3>Available balance</h3>
          <div className="row">
            <Gem size={33} />
            {state.balance.unlimited ? <InfinityIcon size={58} /> : state.balance.credits.toLocaleString()}
          </div>
          <small>
            {state.balance.unlimited ? 'Unlimited test credits. ' : ''}Daily finish rewards:{' '}
            {state.balance.rewards}. LXR only, no cash value.
          </small>
        </div>
        <div className="panel">
          <h3>Developer earnings</h3>
          <div className="row">
            <Gem size={29} />
            {earnings.toLocaleString()}
          </div>
          <small>Your item sales, minus refunded purchases.</small>
        </div>
      </div>
      <div className="section-block">
        <h2 className="section-heading">Transaction history</h2>
        <Tabs
          tabs={['All', 'Purchases', 'Refunds', 'Rewards', 'Developer earnings']}
          value={tab}
          onChange={setTab}
        />
        {!visible ? (
          <Loading error={error} />
        ) : visible.length ? (
          <div className="panel ledger">
            {visible.map((t) => (
              <div key={t.id} className="transaction row">
                <div className={t.amount < 0 ? 'out' : 'in'}>
                  {t.amount < 0 ? <ArrowUpRight /> : <ArrowDownLeft />}
                </div>
                <div className="grow">
                  <Link
                    to={
                      t.kind === 'reward'
                        ? '/discover'
                        : t.asset
                          ? '/marketplace?assets=1&asset=' + t.item
                          : '/marketplace?item=' + t.item
                    }
                  >
                    {t.name}
                  </Link>
                  <small>
                    {t.kind} · {t.other} · {date(t.time)}
                  </small>
                </div>
                {t.kind === 'purchase' &&
                  state.inventory.includes(t.item) &&
                  data?.find((e) => e.item === t.item)?.id === t.id && (
                    <button className="btn small" onClick={() => setRefund(t)}>
                      Refund
                    </button>
                  )}
                <div className={'row amount' + (t.amount > 0 ? ' positive' : '')}>
                  {t.amount > 0 ? '+' : '−'} <Price value={Math.abs(t.amount)} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty icon={Receipt} title="No transactions yet">
            <Link className="btn" to="/marketplace">
              Browse marketplace
            </Link>
          </Empty>
        )}
      </div>
      {refund && (
        <Modal title="Refund purchase?" close={() => setRefund(undefined)}>
          <div className="stack">
            <p>{refund.name} will be removed from your inventory. The original price will be returned.</p>
            <button
              className="btn primary"
              onClick={async () => {
                await mutate(`/items/${refund.item}/refund`, {}, 'Refund completed');
                setRefund(undefined);
              }}
            >
              Refund <Price value={Math.abs(refund.amount)} />
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
