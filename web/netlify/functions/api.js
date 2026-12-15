const { getNestServerlessHandler } = require('../../../backend/dist/serverless');

exports.handler = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false;
  const handler = await getNestServerlessHandler();
  return handler(event, context);
};
