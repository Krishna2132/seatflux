import { Router } from 'express';
import { getMyBookings } from '../controllers/booking.controller';
import { authenticate } from '../middleware/auth.middleware';

const bookingRouter: Router = Router();

bookingRouter.use(authenticate);

bookingRouter.get('/me', getMyBookings);

export default bookingRouter;
