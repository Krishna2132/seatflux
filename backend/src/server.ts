import 'dotenv/config';
import app from './app';

const rawPort = process.env.PORT;
const parsedPort = rawPort ? Number(rawPort) : 5000;
const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 5000;

app.listen(port, () => {
  console.log(`SeatFlux API listening on port ${port}`);
});
