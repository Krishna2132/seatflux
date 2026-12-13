import { NextFunction, Request, Response } from 'express';
import * as eventService from '../services/event.service';
import {
  validateAddSeatsInput,
  validateCreateEventInput,
  validateEventId,
  validateEventSearchFilters,
  validateUpdateEventInput,
} from '../validators/event.validator';

export async function addEventSeats(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validateEventId(req.params.id);
    const { seats } = validateAddSeatsInput(req.body);
    const event = await eventService.addEventSeats(id, seats);
    res.status(200).json({ event });
  } catch (error) {
    next(error);
  }
}

export async function createEvent(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = validateCreateEventInput(req.body);
    const event = await eventService.createEvent(input);
    res.status(201).json({ event });
  } catch (error) {
    next(error);
  }
}

export async function listUpcomingEvents(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const events = await eventService.listUpcomingEvents();
    res.status(200).json({ events });
  } catch (error) {
    next(error);
  }
}

export async function searchEvents(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const filters = validateEventSearchFilters(req.query);
    const events = await eventService.searchUpcomingEvents(filters);
    res.status(200).json({ events });
  } catch (error) {
    next(error);
  }
}

export async function updateEvent(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateEventId(req.params.id);
    const input = validateUpdateEventInput(req.body);
    const event = await eventService.updateEvent(id, input);
    res.status(200).json({ event });
  } catch (error) {
    next(error);
  }
}

export async function deleteEvent(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateEventId(req.params.id);
    await eventService.deleteEvent(id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
