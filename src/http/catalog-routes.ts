// Owner: Chakun Oleksandr
// Files: src/http/catalog-routes.ts
import { Router } from "express";
import { createCategoryWithDishes, updateDishPriceAndStock, deactivateDish, findDishesByName, getCategoryMenu, getStockRisk } from "../services/catalog-service";

export function buildCatalogRouter(): Router {
  const router = Router();
  router.post("/categories/batch", async (req, res, next) => {
    try { res.status(201).json(await createCategoryWithDishes(req.body)); }
    catch (error) { next(error); }
  });
  router.patch("/dishes/:dishId/price-stock", async (req, res, next) => {
    try { res.json(await updateDishPriceAndStock({ ...req.body, dishId: Number(req.params.dishId) })); }
    catch (error) { next(error); }
  });
  router.delete("/dishes/:dishId", async (req, res, next) => {
    try { res.json(await deactivateDish({ dishId: Number(req.params.dishId) })); }
    catch (error) { next(error); }
  });
  router.get("/dishes/search", async (req, res, next) => {
    try { res.json(await findDishesByName({ name: req.query.name, limit: req.query.limit === undefined ? undefined : Number(req.query.limit) })); }
    catch (error) { next(error); }
  });
  router.get("/categories/:categoryId/menu", async (req, res, next) => {
    try { res.json(await getCategoryMenu({ categoryId: Number(req.params.categoryId), page: req.query.page === undefined ? undefined : Number(req.query.page), limit: req.query.limit === undefined ? undefined : Number(req.query.limit) })); }
    catch (error) { next(error); }
  });
  router.get("/analytics/stock-risk", async (_req, res, next) => {
    try { res.json(await getStockRisk()); }
    catch (error) { next(error); }
  });
  return router;
}
