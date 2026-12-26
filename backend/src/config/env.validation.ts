import * as Joi from 'joi';

/**
 * Environment schema. The application refuses to start when a required
 * secret or database setting is missing (Security checklist, Section 10).
 */
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().port().default(3000),

  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgres', 'postgresql'] })
    .empty('')
    .optional(),
  DB_SSL: Joi.boolean().default(false),
  DB_HOST: Joi.string().when('DATABASE_URL', {
    is: Joi.exist(),
    then: Joi.optional(),
    otherwise: Joi.required(),
  }),
  DB_PORT: Joi.number().port().default(5432),
  DB_USER: Joi.string().when('DATABASE_URL', {
    is: Joi.exist(),
    then: Joi.optional(),
    otherwise: Joi.required(),
  }),
  DB_PASSWORD: Joi.string().allow('').when('DATABASE_URL', {
    is: Joi.exist(),
    then: Joi.optional(),
    otherwise: Joi.required(),
  }),
  DB_NAME: Joi.string().when('DATABASE_URL', {
    is: Joi.exist(),
    then: Joi.optional(),
    otherwise: Joi.required(),
  }),

  // Production needs a long secret that is not the placeholder from .env.example.
  JWT_SECRET: Joi.string()
    .required()
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string().min(32).invalid('replace-with-a-long-random-string'),
      otherwise: Joi.string().min(8),
    }),
  JWT_EXPIRES_IN: Joi.string().default('60m'),
  BCRYPT_ROUNDS: Joi.number().integer().min(10).max(15).default(10),

  CORS_ORIGIN: Joi.string().default('http://localhost:5173'),
  // API docs are public when enabled, so production keeps them off unless asked for.
  SWAGGER_ENABLED: Joi.boolean().when('NODE_ENV', {
    is: 'production',
    then: Joi.boolean().default(false),
    otherwise: Joi.boolean().default(true),
  }),
  DEFAULT_COUNTRY_CODE: Joi.string()
    .pattern(/^\d{1,3}$/)
    .default('92'),

  UPLOAD_DIR: Joi.string().default('uploads'),
  MAX_UPLOAD_MB: Joi.number().min(1).max(50).default(5),
  MATCH_USE_TRGM: Joi.boolean().default(true),
  SEED_DEMO_PASSWORD: Joi.string().optional(),
});
