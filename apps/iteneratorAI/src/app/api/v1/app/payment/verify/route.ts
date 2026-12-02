import { requireAuth } from "@/utils/authUtils";
import { verifySchema } from "@/zodTypes/verify";
import { NextRequest, NextResponse } from "next/server";
import prisma, { Prisma } from "@repo/db";
import z from "zod";
import { createHmac, timingSafeEqual } from "crypto";
import "dotenv";
import { notificationEmitter } from "@/lib/notificationEmitter/notificationEventEmitter";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth();
    if (!auth.success) return auth.response;
    const { id } = auth.details;

    const reqBody = await req.json();
    const { success } = verifySchema.safeParse(reqBody);
    if (!success)
      return NextResponse.json({ msg: "invalid inputs" }, { status: 401 });

    const incomingData: z.infer<typeof verifySchema> = reqBody;

    const { razorpay_order_id } = incomingData;
    const orderExists = await prisma.order.findUnique({
      where: { razorpayOrderId: razorpay_order_id, userId: id },
      include: { user: true },
    });

    if (!orderExists || !orderExists.user)
      return NextResponse.json({ msg: "invalid data" }, { status: 401 });
    function verifySignature(
      razorpayOrderId: string,
      razorpayPaymentId: string,
      receivedSignature: string,
      keySecret: string,
    ) {
      const body = razorpayOrderId + "|" + razorpayPaymentId;
      const expectedSignature = createHmac("sha256", keySecret)
        .update(body)
        .digest("hex");
      return timingSafeEqual(
        Buffer.from(expectedSignature, "hex"),
        Buffer.from(receivedSignature, "hex"),
      );
    }
    const isValid = verifySignature(
      orderExists.razorpayOrderId,
      incomingData.razorpay_payment_id,
      incomingData.razorpay_signature,
      process.env.RAZORPAY_SECRET!,
    );

    if (!isValid)
      return NextResponse.json({ msg: "payment invalid" }, { status: 401 });

    try {
      const paymentProcessingTransaction = await prisma.$transaction(
        async (tx) => {
          const paymentInserted = await tx.payment.create({
            data: {
              razorpayPaymentId: incomingData.razorpay_payment_id,
              razorpayOrderId: orderExists.razorpayOrderId,
              status: "captured",
              amount: orderExists.amount,
              currency: orderExists.currency,
              paymentFulfillment: { create: { fulfilled: false } },
            },
            include: { paymentFulfillment: true },
          });

          const { userId, product } = orderExists;
          const currentExpiry = orderExists.user.productExpiry;
          async function fulfillFurtherTransaction(newExpiryDate: Date) {
            if (!paymentInserted.paymentFulfillment) {
              throw new Error("something went wrong");
            }
            const userMarkedPaid = await tx.user.update({
              where: { id: userId },
              data: { product, paidUser: true, productExpiry: newExpiryDate },
            });

            const paymentFulfilled = await tx.paymentFulfillment.update({
              where: { id: paymentInserted.paymentFulfillment.id },
              data: { fulfilled: true },
            });
            if (!userMarkedPaid || !paymentFulfilled) {
              throw new Error("something went wrong  ");
            }
          }

          if (!currentExpiry) {
            const newExpiryDate = new Date();
            newExpiryDate.setDate(newExpiryDate.getDate() + 30);
            await fulfillFurtherTransaction(newExpiryDate);
            notificationEmitter.emit(`user:${userId}`, {
              type: "notification",
              purpose: "payment fulfillment",
              product,
              orderId: orderExists.razorpayOrderId,
              paymentId: paymentInserted.razorpayPaymentId,
            });
            return true;
          }

          const newExpiryDate = new Date();
          newExpiryDate.setDate(currentExpiry.getDate() + 30);
          await fulfillFurtherTransaction(newExpiryDate);
          notificationEmitter.emit(`user:${userId}`, {
            type: "notification",
            purpose: "payment fulfillment",
            product,
            orderId: orderExists.razorpayOrderId,
            paymentId: paymentInserted.razorpayPaymentId,
          });
          return true;
        },
      );

      if (paymentProcessingTransaction) {
        return NextResponse.json({ msg: "payment fulfilled" });
      } else {
        return NextResponse.json(
          { msg: "could not process payment" },
          { status: 500 },
        );
      }
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return NextResponse.json({ msg: "your payment is being processed" });
      }
      console.error(error);
      return NextResponse.json(
        {
          msg:
            "error processing payment, please try again or wait  " +
            (error instanceof Error ? " : " + error.message : ""),
        },
        { status: 500 },
      );
    }
  } catch (error) {
    console.error(error);
    return NextResponse.json({ msg: "internal server error" }, { status: 500 });
  }
}
