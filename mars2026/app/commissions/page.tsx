import {
  CommissionHeader,
  DeliveryMethod,
  paymentTerms,
  TermList,
  usageTerms,
} from "@/components/commission-terms";

export default function CommissionsPage() {
  return (
    <main className="commission-page">
      <div className="commission-layout">
        <section
          className="commission-terms"
          id="commission"
          aria-labelledby="commission-title"
        >
          <CommissionHeader />

          <div className="commission-terms-grid">
            <section
              className="commission-delivery"
              aria-labelledby="delivery-title"
            >
              <h2 id="delivery-title">Method of Delivery</h2>
              <DeliveryMethod />
            </section>

            <TermList terms={usageTerms} />
            <TermList terms={paymentTerms} />
          </div>
        </section>
      </div>
    </main>
  );
}
