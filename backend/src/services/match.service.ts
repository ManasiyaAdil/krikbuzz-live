import type { MatchEventPublisher } from '../cricket/events';
import type { RandomSource, SimulatedDeliveryOutcome } from '../cricket/rules';
import type {
  BallDTO,
  MatchSummaryDTO,
  PrismaMatchRepository,
  ScorecardDTO,
  SimulateCommitResult
} from '../repositories/match.repository';
import { Errors } from '../utils/errors';

export interface MatchServiceDeps {
  matchRepository: PrismaMatchRepository;
  eventPublisher: MatchEventPublisher;
}

export class MatchService {
  constructor(private readonly deps: MatchServiceDeps) {}

  async listMatches(): Promise<MatchSummaryDTO[]> {
    return this.deps.matchRepository.listMatches();
  }

  async getMatchById(matchId: string): Promise<MatchSummaryDTO> {
    const match = await this.deps.matchRepository.getMatchSummaryById(matchId);
    if (!match) {
      throw Errors.notFound(`Match "${matchId}" not found`);
    }
    return match;
  }

  async getBallsSince(matchId: string, since: number): Promise<BallDTO[]> {
    const balls = await this.deps.matchRepository.getBallsSince(matchId, since);
    if (balls === null) {
      throw Errors.notFound(`Match "${matchId}" not found`);
    }
    return balls;
  }

  async getScorecard(matchId: string): Promise<ScorecardDTO> {
    const scorecard = await this.deps.matchRepository.getScorecard(matchId);
    if (!scorecard) {
      throw Errors.notFound(`Match "${matchId}" not found`);
    }
    return scorecard;
  }

  /**
   * Single shared simulation path used by BOTH automatic scheduler ticks and
   * admin POST /api/matches/:id/simulate requests.
   * Domain events are published STRICTLY AFTER the PostgreSQL transaction commits.
   */
  async simulateOneDelivery(
    matchId: string,
    options?: {
      rand?: RandomSource;
      forcedOutcome?: SimulatedDeliveryOutcome;
      beforeCommitHook?: () => void | Promise<void>;
    }
  ): Promise<SimulateCommitResult> {
    const committed = await this.deps.matchRepository.simulateOneDelivery(matchId, {
      ...options,
      onCommitted: (events) => {
        for (const event of events) {
          this.deps.eventPublisher.publish(event);
        }
      }
    });
    return committed;
  }
}
