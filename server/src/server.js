import 'dotenv/config';
import { loadConfig } from './config/env.js';
import { checkDbHealth, closeDb, connectDb } from './config/db.js';
import { createUserRepository, ensureUsersCollection } from './models/userModel.js';
import { ensureCategoriesCollection } from './models/categoryModel.js';
import { ensureTopicsCollection } from './models/topicModel.js';
import { ensureCareersCollection } from './models/careerModel.js';
import { createEnrollmentRepository, ensureEnrollmentsCollection } from './models/enrollmentModel.js';
import { ensureRoadmapsCollection } from './models/roadmapModel.js';
import {
  createResourceRepository,
  ensureResourcesCollection,
} from './models/resourceModel.js';
import {
  createInterviewItemRepository,
  ensureInterviewItemsCollection,
} from './models/interviewItemModel.js';
import {
  createTopicProgressRepository,
  ensureTopicProgressCollection,
} from './models/topicProgressModel.js';
import { createDiscoveryRepository } from './repositories/discoveryRepository.js';
import { createDiscoveryService } from './services/discoveryService.js';
import { createEnrollmentService } from './services/enrollmentService.js';
import { createRoadmapService } from './services/roadmapService.js';
import { createProgressService } from './services/progressService.js';
import { createTopicService } from './services/topicService.js';
import { createStudentInterviewService } from './services/studentInterviewService.js';
import { createAdminInventoryService } from './services/adminInventoryService.js';
import { createYouTubeService } from './services/youtubeService.js';
import { createCloudinaryService } from './services/cloudinaryService.js';
import { createAdminResourceService } from './services/adminResourceService.js';
import { createAdminInterviewService } from './services/adminInterviewService.js';
import { createResourceDeliveryService } from './services/resourceDeliveryService.js';
import { createApp } from './app.js';

async function ensureBaseCollections(db) {
  await ensureUsersCollection(db);
  await ensureCategoriesCollection(db);
  await ensureTopicsCollection(db);
  await ensureCareersCollection(db);
  await ensureEnrollmentsCollection(db);
  await ensureRoadmapsCollection(db);
  await ensureTopicProgressCollection(db);
  await ensureResourcesCollection(db);
  await ensureInterviewItemsCollection(db);
}

/**
 * Create a graceful shutdown handler for SIGINT and SIGTERM.
 */
export function createShutdownHandler({
  server,
  closeDatabase,
  logger = console,
  exit = (code) => process.exit(code),
  timeoutMs = 5000,
}) {
  let shuttingDown = false;

  return async function handleShutdown(signal) {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info(`Received ${signal}; shutting down SkillSync server.`);

    const forceTimer = setTimeout(() => {
      logger.error('Graceful shutdown timed out.');
      exit(1);
    }, timeoutMs);
    if (typeof forceTimer.unref === 'function') {
      forceTimer.unref();
    }

    try {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await closeDatabase();
      clearTimeout(forceTimer);
      exit(0);
    } catch (error) {
      clearTimeout(forceTimer);
      logger.error('Error during graceful shutdown:', error?.message || 'Unknown error');
      exit(1);
    }
  };
}

/**
 * Validate config, verify MongoDB connectivity, ensure indexes, and start the HTTP server.
 */
export async function startServer({
  envSource = process.env,
  connect = connectDb,
  ensureCollections = ensureBaseCollections,
  buildUserRepo = createUserRepository,
  buildDiscoveryRepo = createDiscoveryRepository,
  buildEnrollmentRepo = createEnrollmentRepository,
  buildTopicProgressRepo = createTopicProgressRepository,
  buildResourceRepo = createResourceRepository,
  buildInterviewItemRepo = createInterviewItemRepository,
  buildDiscoveryService = createDiscoveryService,
  buildEnrollmentService = createEnrollmentService,
  buildRoadmapService = createRoadmapService,
  buildProgressService = createProgressService,
  buildTopicService = createTopicService,
  buildStudentInterviewService = createStudentInterviewService,
  buildAdminInventoryService = createAdminInventoryService,
  buildYouTubeService = createYouTubeService,
  buildCloudinaryService = createCloudinaryService,
  buildAdminResourceService = createAdminResourceService,
  buildAdminInterviewService = createAdminInterviewService,
  buildResourceDeliveryService = createResourceDeliveryService,
  checkHealth = checkDbHealth,
  closeDatabase = closeDb,
  logger = console,
} = {}) {
  const config = loadConfig(envSource);
  const { db } = await connect(config);
  await ensureCollections(db);
  const userRepo = buildUserRepo(db);
  const discoveryRepo = buildDiscoveryRepo(db);
  const enrollmentRepo = buildEnrollmentRepo(db);
  const topicProgressRepo = buildTopicProgressRepo(db);
  const resourceRepo = buildResourceRepo(db);
  const interviewItemRepo = buildInterviewItemRepo(db);
  const discoveryService = buildDiscoveryService({ discoveryRepo });
  const enrollmentService = buildEnrollmentService({
    enrollmentRepo,
    discoveryRepo,
    topicProgressRepo,
    resourceRepo,
  });
  const roadmapService = buildRoadmapService({
    discoveryRepo,
    enrollmentRepo,
    topicProgressRepo,
    resourceRepo,
  });
  const progressService = buildProgressService({
    topicProgressRepo,
    enrollmentRepo,
    discoveryRepo,
  });
  const topicService = buildTopicService({
    discoveryRepo,
    enrollmentRepo,
    topicProgressRepo,
    resourceRepo,
  });
  const studentInterviewService = buildStudentInterviewService({
    discoveryRepo,
    interviewItemRepo,
  });
  const adminInventoryService = buildAdminInventoryService({
    discoveryRepo,
    resourceRepo,
  });
  const youtubeService = buildYouTubeService({
    apiKey: config.youtubeApiKey,
    timeoutMs: config.youtubeTimeoutMs,
  });
  const cloudinaryService = buildCloudinaryService({
    cloudName: config.cloudinaryCloudName,
    apiKey: config.cloudinaryApiKey,
    apiSecret: config.cloudinaryApiSecret,
    env: config.cloudinaryEnv,
    timeoutMs: config.cloudinaryTimeoutMs,
  });
  const adminResourceService = buildAdminResourceService({
    resourceRepo,
    youtubeService,
    cloudinaryService,
  });
  const adminInterviewService = buildAdminInterviewService({
    interviewItemRepo,
  });
  const resourceDeliveryService = buildResourceDeliveryService({
    resourceRepo,
    discoveryRepo,
    cloudinaryService,
  });

  const app = createApp({
    config,
    checkDbHealth: checkHealth,
    userRepo,
    discoveryService,
    enrollmentService,
    roadmapService,
    progressService,
    topicService,
    studentInterviewService,
    adminInventoryService,
    adminResourceService,
    adminInterviewService,
    resourceDeliveryService,
  });

  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(config.port, () => resolve(listener));
    listener.on('error', reject);
  });

  logger.info(`SkillSync API listening on port ${config.port} (${config.nodeEnv})`);
  return { app, server, config, closeDatabase };
}

const isMainModule =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMainModule) {
  startServer()
    .then(({ server, closeDatabase }) => {
      const handleShutdown = createShutdownHandler({ server, closeDatabase });
      process.on('SIGINT', () => handleShutdown('SIGINT'));
      process.on('SIGTERM', () => handleShutdown('SIGTERM'));
    })
    .catch((error) => {
      console.error(error?.message || 'Server startup failed');
      process.exit(1);
    });
}
