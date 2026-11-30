"use client";

import { signOut, useSession } from "next-auth/react";
import { useState } from "react";

export default function Dashboard() {
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const authData = useSession();

  return (
    <>
      <div className="text-3xl text-center font-semibold">page</div>
      {authData.status === "authenticated" || authData.data ? (
        <div>
          {" "}
          <button
            className="border-2 border-white text-xl font-bold cursor-pointer"
            onClick={() => signOut()}
          >
            signout
          </button>
          <button
            onClick={async () => {
              try {
                const response = await fetch(
                  "http://localhost:3000/api/v1/app/orders",
                  {
                    method: "POST",
                    body: JSON.stringify({ product: "premium" }),
                  },
                );
                if (!response.ok) setError("an error occured");

                const data = await response.json();

                if (!data) setError("an error occured");

                const { amount, currency, razorpayKeyId, razorpayOrderId } =
                  data;
                const paymentOptions = {
                  key: razorpayKeyId,
                  amount,
                  currency,
                  name: "iteneratorAI",
                  description: "test transaction",
                  order_id: razorpayOrderId,
                  callback_url: "http://localhost:3000/payment-success",
                  prefill: {
                    name: authData.data.user.name,
                    email: authData.data.user.email,
                    contact: "99999999",
                  },
                  theme: { color: "#F37254" },
                };
                const rzp = new window.Razorpay(paymentOptions);
                rzp.open();
              } catch (error) {
                if (error instanceof Error) setError(error.message);
              }
            }}
            className="mx-auto absolute top-1/2 bottom-1/2 text-white bg-blue-900 rounded-md p-4 "
          >
            pay now
          </button>
        </div>
      ) : (
        ""
      )}
      {error ? (
        <div className="text-red-500 text-3xl">an error occured</div>
      ) : (
        ""
      )}
    </>
  );
}
