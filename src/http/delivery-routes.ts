// Owner: Oleksii Taraiev (@Jutsu78)
// Files: src/http/delivery-routes.ts
import { Router } from "express";
import {
  batchOnboardCouriers,
  deactivateCourier,
  getDeliveryAnalytics,
  listActiveCouriersByVehicle,
  listOrdersAwaitingCourier,
  transitionOrderStatus,
} from "../services/delivery-service";

export function buildDeliveryRouter(): Router {
  const router = Router();

  router.post("/couriers/batch", async (req, res, next) => {
    try {
      res.status(201).json(await batchOnboardCouriers(req.body));
    } catch (error) {
      next(error);
    }
  });

  router.get("/couriers/active", async (req, res, next) => {
    try {
      res.json(
        await listActiveCouriersByVehicle({
          vehicleType: req.query.vehicleType,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.delete("/couriers/:courierId", async (req, res, next) => {
    try {
      res.json(
        await deactivateCourier({ courierId: Number(req.params.courierId) }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.get("/orders/awaiting-courier", async (req, res, next) => {
    try {
      const query = req.query as Record<string, string>;
      res.json(
        await listOrdersAwaitingCourier({
          ...(query.status === undefined ? {} : { status: query.status }),
          ...(query.page === undefined ? {} : { page: Number(query.page) }),
          ...(query.limit === undefined ? {} : { limit: Number(query.limit) }),
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.patch("/orders/:orderId/status", async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      res.json(
        await transitionOrderStatus({
          orderId: Number(req.params.orderId),
          expectedStatus: body.expectedStatus,
          nextStatus: body.nextStatus,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.get("/analytics/delivery-performance", async (_req, res, next) => {
    try {
      res.json(await getDeliveryAnalytics());
    } catch (error) {
      next(error);
    }
  });

  return router;
}