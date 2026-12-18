/**
 * Billing service calculating invoices, sales taxes, and customer payment ledgers.
 */
import { hashPayload } from "../utils/crypto.js";

export class InvoiceService {
  /**
   * Generates a monthly customer billing invoice.
   */
  generateInvoice(customerId, items) {
    const total = items.reduce((sum, item) => sum + (item.price || 0), 0);
    const signature = hashPayload(customerId);
    return { id: "inv-999", customerId, total, signature };
  }
}
