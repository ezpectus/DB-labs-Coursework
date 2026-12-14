// Owner: 2YGitLeader (@2YGitLeader)
// Files: src/http/restaurant-routes.ts
import { Router } from "express";
import * as service from "../services/restaurant-service";
import { buildRestaurantRouter } from "./restaurant-routes";
router.use(buildRestaurantRouter());

const num = (value: unknown) => (value === undefined ? undefined : Number(value));

export function buildRestaurantRouter(): Router {
  const router = Router();

  router.post("/restaurants", async (req, res, next) => {
    try { res.status(201).json(await service.createRestaurantWithMenu(req.body)); }
    catch (error) { next(error); }
  });

  router.patch("/restaurants/:restaurantId/profile", async (req, res, next) => {
    try {
      res.json(await service.updateRestaurantProfile({ ...req.body, restaurantId: Number(req.params.restaurantId) }));
    } catch (error) { next(error); }
  });

  router.delete("/restaurants/:restaurantId", async (req, res, next) => {
    try { res.json(await service.deactivateRestaurant({ restaurantId: Number(req.params.restaurantId) })); }
    catch (error) { next(error); }
  });

  router.get("/restaurants", async (req, res, next) => {
    try {
      const { cuisine, page, limit } = req.query;
      res.json(await service.listActiveRestaurantsByCuisine({ cuisine, page: num(page), limit: num(limit) }));
    } catch (error) { next(error); }
  });

  // Окремий шлях із /filtered: GET /restaurants/:id/menu належить пакету M1.
  router.get("/restaurants/:restaurantId/menu/filtered", async (req, res, next) => {
    try {
      const { categoryId, minPrice, maxPrice } = req.query;
      res.json(
        await service.getFilteredMenu({
          restaurantId: Number(req.params.restaurantId),
          categoryId: num(categoryId),
          minPrice,
          maxPrice,
        }),
      );
    } catch (error) { next(error); }
  });

  router.get("/analytics/top-dishes", async (req, res, next) => {
    try { res.json(await service.getTopDishes({ categoryId: Number(req.query.categoryId) })); }
    catch (error) { next(error); }
  });

  return router;
}
