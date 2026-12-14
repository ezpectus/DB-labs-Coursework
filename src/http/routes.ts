// Owner: Denys Stepanenko (@ezpectus)
// Files: src/http/routes.ts
import { Router, type NextFunction, type Response } from "express";
import { buildCatalogRouter } from "./catalog-routes";
import { buildDeliveryRouter } from "./delivery-routes";
import { buildRestaurantRouter } from "./restaurant-routes";
import { checkoutOrder } from "../services/checkout-service";
import { assignCourier } from "../services/courier-service";
import { deleteCustomer } from "../services/customer-service";
import {
  changeCustomerPhone,
  deleteCancelledOrder,
  getCustomerLifetimeValue,
  getRestaurantHistory,
  listActiveCustomers,
  registerWithFirstOrder,
} from "../services/customer-account-service";
import { getRestaurantMenu } from "../services/menu-service";
import { getOrderHistory } from "../services/order-history-service";
import {
  getAverageCheckPerRestaurant,
  getMonthlyRevenue,
} from "../services/analytics-service";
import {
  batchSettleCodOrders,
  deletePendingPayment,
  listOrdersWithPaymentStatus,
  listPayments,
  refundPayment,
} from "../services/payment-service";
import {
  deleteOrderItem,
  getCustomerRetention,
  getOrderItems,
  listDeliveredOrdersForReorder,
  reorderDeliveredOrder,
  updateOrderItems,
} from "../services/order-items-service";

function intParam(value: string): number {
  return Number(value);
}

function numberFromQuery(value: unknown) {
  if (typeof value === "string") return Number(value);
  return value;
}

async function sendResult(res: Response, next: NextFunction, result: Promise<unknown>, status = 200) {
  try {
    const data = await result;
    res.status(status).json(data);
  } catch (error) {
    next(error);
  }
}

export function buildRouter(): Router {
  const router = Router();

  router.post("/orders", async (req, res, next) => {
    try {
      const order = await checkoutOrder(req.body);
      res.status(201).json(order);
    } catch (error) {
      next(error);
    }
  });

  router.post("/orders/:orderId/courier", async (req, res, next) => {
    try {
      const result = await assignCourier({
        orderId: intParam(req.params.orderId),
        courierId: (req.body ?? {}).courierId,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/customers/:customerId", async (req, res, next) => {
    try {
      const result = await deleteCustomer({
        customerId: intParam(req.params.customerId),
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/customers/:customerId/orders", async (req, res, next) => {
    try {
      const query = req.query as Record<string, string>;
      const history = await getOrderHistory({
        customerId: intParam(req.params.customerId),
        ...(query.page === undefined ? {} : { page: Number(query.page) }),
        ...(query.limit === undefined ? {} : { limit: Number(query.limit) }),
      });
      res.json(history);
    } catch (error) {
      next(error);
    }
  });

  router.get("/restaurants/:restaurantId/menu", async (req, res, next) => {
    try {
      const query = req.query as Record<string, string>;
      const menu = await getRestaurantMenu({
        restaurantId: intParam(req.params.restaurantId),
        ...(query.categoryId === undefined
          ? {}
          : { categoryId: Number(query.categoryId) }),
      });
      res.json(menu);
    } catch (error) {
      next(error);
    }
  });

  router.get("/analytics/monthly-revenue", async (_req, res, next) => {
    try {
      const rows = await getMonthlyRevenue();
      res.json(rows);
    } catch (error) {
      next(error);
    }
  });

  // M5 — Andrey Konkus (@konkusandrey-gif)
  router.post("/payments/cod/batch-settle", async (req, res, next) => {
    try {
      const payments = await batchSettleCodOrders(req.body);
      res.status(201).json(payments);
    } catch (error) {
      next(error);
    }
  });

  router.post("/payments/:paymentId/refund", async (req, res, next) => {
    try {
      const payment = await refundPayment({
        paymentId: intParam(req.params.paymentId),
      });
      res.json(payment);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/payments/:paymentId", async (req, res, next) => {
    try {
      const query = req.query as Record<string, string>;
      const result = await deletePendingPayment({
        paymentId: intParam(req.params.paymentId),
        ...(query.olderThanMinutes === undefined
          ? {}
          : { olderThanMinutes: Number(query.olderThanMinutes) }),
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/payments", async (req, res, next) => {
    try {
      const query = req.query as Record<string, string>;
      const result = await listPayments({
        ...(query.method === undefined ? {} : { method: query.method }),
        ...(query.status === undefined ? {} : { status: query.status }),
        ...(query.page === undefined ? {} : { page: Number(query.page) }),
        ...(query.limit === undefined ? {} : { limit: Number(query.limit) }),
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/orders/payment-status", async (req, res, next) => {
    try {
      const query = req.query as Record<string, string>;
      const result = await listOrdersWithPaymentStatus({
        ...(query.from === undefined ? {} : { from: query.from }),
        ...(query.to === undefined ? {} : { to: query.to }),
        ...(query.paymentStatus === undefined
          ? {}
          : { paymentStatus: query.paymentStatus }),
        ...(query.page === undefined ? {} : { page: Number(query.page) }),
        ...(query.limit === undefined ? {} : { limit: Number(query.limit) }),
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/analytics/average-check", async (_req, res, next) => {
    try {
      const rows = await getAverageCheckPerRestaurant();
      res.json(rows);
    } catch (error) {
      next(error);
    }
  });

  // M7 — @sanyalovemoney
  router.put("/orders/:orderId/items", async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const order = await updateOrderItems({
        ...body,
        orderId: intParam(req.params.orderId),
      });
      res.json(order);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/orders/:orderId/items/:itemId", async (req, res, next) => {
    try {
      const query = req.query as Record<string, string>;
      const order = await deleteOrderItem({
        orderId: intParam(req.params.orderId),
        dishId: intParam(req.params.itemId),
        ...(query.expectedUpdatedAt === undefined
          ? {}
          : { expectedUpdatedAt: query.expectedUpdatedAt }),
      });
      res.json(order);
    } catch (error) {
      next(error);
    }
  });

  router.post("/orders/:orderId/reorder", async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const order = await reorderDeliveredOrder({
        ...body,
        sourceOrderId: intParam(req.params.orderId),
      });
      res.status(201).json(order);
    } catch (error) {
      next(error);
    }
  });

  router.get("/orders/:orderId/items", async (req, res, next) => {
    try {
      const result = await getOrderItems({
        orderId: intParam(req.params.orderId),
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get(
    "/customers/:customerId/delivered-orders",
    async (req, res, next) => {
      try {
        const query = req.query as Record<string, string>;
        const orders = await listDeliveredOrdersForReorder({
          customerId: intParam(req.params.customerId),
          ...(query.limit === undefined ? {} : { limit: Number(query.limit) }),
          ...(query.offset === undefined
            ? {}
            : { offset: Number(query.offset) }),
        });
        res.json(orders);
      } catch (error) {
        next(error);
      }
    },
  );

  router.get("/analytics/customer-retention", async (req, res, next) => {
    try {
      const query = req.query as Record<string, string>;
      const rows = await getCustomerRetention({
        ...(query.from === undefined ? {} : { from: query.from }),
        ...(query.to === undefined ? {} : { to: query.to }),
      });
      res.json(rows);
    } catch (error) {
      next(error);
    }
  });

  router.use(buildCatalogRouter());
  router.use(buildDeliveryRouter());
  // M2: @2YGitLeader
  router.use(buildRestaurantRouter());
  // M4: Kyrylo (@kirgafan)
  router.post("/customers/first-order", (req, res, next) => {
    return sendResult(res, next, registerWithFirstOrder(req.body), 201);
  });

  router.patch("/customers/:customerId/contact", (req, res, next) => {
    const input = {
      customerId: intParam(req.params.customerId),
      expectedPhone: req.body?.expectedPhone,
      phone: req.body?.phone,
    };
    return sendResult(res, next, changeCustomerPhone(input));
  });

  router.delete("/orders/:orderId", (req, res, next) => {
    const orderId = intParam(req.params.orderId);
    return sendResult(res, next, deleteCancelledOrder({ orderId }));
  });

  router.get("/customers/active", (req, res, next) => {
    return sendResult(res, next, listActiveCustomers(req.query.date));
  });

  router.get("/customers/:customerId/restaurants/:restaurantId/orders", (req, res, next) => {
    const input = {
      customerId: intParam(req.params.customerId),
      restaurantId: intParam(req.params.restaurantId),
      page: numberFromQuery(req.query.page),
      limit: numberFromQuery(req.query.limit),
    };
    return sendResult(res, next, getRestaurantHistory(input));
  });

  router.get("/analytics/customer-ltv", (_req, res, next) => {
    return sendResult(res, next, getCustomerLifetimeValue());
  });

  return router;
}
