interface Window {
  Razorpay: new (options: {
    key: string;
    amount: number;
    currency: string;
    name: string;
    description: string;
    order_id: string;
    callback_url: string;
    prefill: {
      name: string | null | undefined;
      email: string | null | undefined;
      contact: string;
    };
    theme: {
      color: string;
    };
  }) => {
    open: () => void;
  };
}
