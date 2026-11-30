/**
 * Validates request parts with zod schemas and exposes the parsed (typed,
 * stripped) values on `req.validated`. Handlers must read from `req.validated`,
 * never from raw `req.body`, so unknown fields cannot be mass-assigned.
 *
 *   router.post('/x', validate({ body: schema }), handler)
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const validated = {};
    for (const part of ['params', 'query', 'body']) {
      if (schemas[part]) {
        // parse() throws ZodError, which errorHandler turns into a 400.
        validated[part] = schemas[part].parse(req[part] ?? {});
      }
    }
    // Merged, so a route can validate params before a multipart body is parsed.
    req.validated = { ...req.validated, ...validated };
    next();
  };
}
