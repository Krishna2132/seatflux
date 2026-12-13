import { NextFunction, Request, Response } from 'express';
import * as bookingService from '../services/booking.service';
import {
  validateBookingId,
  validateCancelBookingPayload,
  validateCreateBookingInput,
  validateEventId,
} from '../validators/booking.validator';

function getAuthenticatedUserId(req: Request): string {
  if (!req.user) {
    throw Object.assign(new Error('Authentication required'), { statusCode: 401 });
  }

  return req.user.id;
}

export async function bookEvent(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = getAuthenticatedUserId(req);
    const eventId = validateEventId(req.params.id);
    const input = validateCreateBookingInput(req.body);
    const booking = await bookingService.bookEventTickets(userId, eventId, input);
    res.status(201).json({ booking });
  } catch (error) {
    next(error);
  }
}

export async function getMyBookings(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = getAuthenticatedUserId(req);
    const bookings = await bookingService.getUserBookings(userId);
    res.status(200).json({ bookings });
  } catch (error) {
    next(error);
  }
}

export async function cancelBooking(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = getAuthenticatedUserId(req);
    const bookingId = validateBookingId(req.params.id);
    validateCancelBookingPayload(req.body);
    const booking = await bookingService.cancelBooking(userId, bookingId);
    res.status(200).json({ booking });
  } catch (error) {
    next(error);
  }
}
