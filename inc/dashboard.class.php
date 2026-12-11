<?php

use Glpi\DBAL\QueryExpression;
use Glpi\DBAL\QuerySubQuery;

/**
 * Plugin DashSupervisao - Camada de dados (hierarquia de grupo requerente)
 *
 * Escopo de dados:
 *   - Admin (direito Configuração > Atualizar): todos os grupos.
 *   - Demais: grupo padrão do usuário (ou todos os grupos dele, se não houver padrão)
 *     + todos os subgrupos descendentes.
 *   - O filtro group_id só é aceito se estiver dentro desse escopo.
 * Chamados entram no escopo quando um grupo do escopo é GRUPO REQUERENTE (glpi_groups_tickets.type = 1).
 * Todas as consultas respeitam as entidades ativas do usuário.
 */
class PluginDashsupervisaoDashboard
{
    private const ACTOR_REQUESTER = 1;          // glpi_groups_tickets.type / glpi_tickets_users.type
    private const ST_DONE         = [5, 6];
    private const TICKETS_LIMIT   = 200;
    private const PEOPLE_LIMIT    = 20;
    private const TOP_CATEGORIES  = 8;
    private const COLORS          = ['#3b82f6', '#a855f7', '#22c55e', '#f59e0b', '#06b6d4'];

    private const STATUS_LABELS = [
        1  => 'Novo',
        10 => 'Aprovação',
        2  => 'Em atendimento (atribuído)',
        3  => 'Em atendimento (planejado)',
        4  => 'Pendente',
        5  => 'Solucionado',
        6  => 'Fechado',
    ];

    /** Cache por requisição dos grupos permitidos ao usuário */
    private static ?array $allowedGroupIds = null;

    // =====================================================================
    // Endpoints
    // =====================================================================

    /** action=dashboard_data */
    public static function getDashboardData(?int $rootGroupId = null): array
    {
        $groupIds = self::resolveScope($rootGroupId);
        $where    = self::ticketWhere($groupIds);

        $byStatus    = self::countByStatus($where);
        $total       = array_sum($byStatus);
        $resolvidos  = $byStatus[5] ?? 0;
        $fechados    = $byStatus[6] ?? 0;
        $finalizados = $resolvidos + $fechados;

        $activeNames = !empty($rootGroupId) && !empty($groupIds)
            ? self::groupNames([(int) $rootGroupId])
            : self::getUserHierarchyNames();

        return [
            'hierarchy' => [
                'groups'         => self::getHierarchyGroupsList(),
                'user_hierarchy' => $activeNames,
                'active_names'   => $activeNames,
            ],
            'cards_top' => [
                'total'     => $total,
                'abertos'   => $byStatus[1] ?? 0,
                'andamento' => ($byStatus[2] ?? 0) + ($byStatus[3] ?? 0),
                'pendentes' => $byStatus[4] ?? 0,
            ],
            'cards_bottom' => [
                'resolvidos' => $resolvidos,
                'fechados'   => $fechados,
                'taxa'       => $total > 0 ? (int) round(($finalizados / $total) * 100) : 0,
            ],
            'charts' => [
                'trend_line'     => self::trendLast30Days($where),
                'cat_bar'        => self::topCategories($where),
                'opened_by_user' => self::requesterStats($where),
                'monthly_opened' => self::monthlySeries($where, 'date', false),
                'monthly_solved' => self::monthlySeries($where, 'solvedate', true),
            ],
        ];
    }

    /** action=ranking_list | get_ranking — pessoas que mais abriram chamados no escopo */
    public static function getRanking(?int $rootGroupId = null): array
    {
        $groupIds = self::resolveScope($rootGroupId);
        if (empty($groupIds)) {
            return [];
        }

        $ranking = [];
        foreach (self::requesterStats(self::ticketWhere($groupIds)) as $i => $row) {
            $ranking[] = [
                'name'               => $row['pessoa'],
                'avatar'             => $row['avatar'],
                'grupos_requerentes' => $row['grupos_requerentes'],
                'tickets'            => $row['total'],
                'points'             => $row['total'],
                'color'              => self::COLORS[$i % count(self::COLORS)],
            ];
        }
        return $ranking;
    }

    /** action=tickets_list — 200 chamados mais recentes do escopo */
    public static function getTicketsList(?int $rootGroupId = null): array
    {
        global $DB;

        $groupIds = self::resolveScope($rootGroupId);
        if (empty($groupIds)) {
            return [];
        }

        $iterator = $DB->request([
            'SELECT'    => ['t.id', 't.name', 't.date', 't.status', 'c.completename AS category'],
            'FROM'      => 'glpi_tickets AS t',
            'LEFT JOIN' => [
                'glpi_itilcategories AS c' => ['ON' => ['c' => 'id', 't' => 'itilcategories_id']],
            ],
            'WHERE' => self::ticketWhere($groupIds),
            'ORDER' => ['t.date DESC', 't.id DESC'],
            'LIMIT' => self::TICKETS_LIMIT,
        ]);

        $raw = [];
        foreach ($iterator as $row) {
            $raw[(int) $row['id']] = $row;
        }
        if (empty($raw)) {
            return [];
        }

        [$requesters, $reqGroups] = self::requestersByTicket(array_keys($raw));

        $tickets = [];
        foreach ($raw as $id => $row) {
            $status = (int) $row['status'];
            $title  = trim((string) ($row['name'] ?? ''));
            if ($title === '') {
                $title = !empty($row['category']) ? (string) $row['category'] : 'Chamado #' . $id;
            }
            $requester = !empty($requesters[$id]) ? implode(', ', $requesters[$id]) : 'Não informado';

            $tickets[] = [
                'id'                => $id,
                'name'              => $title,
                'title'             => $title,
                'ticket'            => '#' . $id,
                'date'              => $row['date'] ?? '',
                'category'          => $row['category'] ?? 'Geral',
                'requester_name'    => $requester,
                'user_name'         => $requester,
                'requester_group'   => !empty($reqGroups[$id]) ? implode(', ', $reqGroups[$id]) : 'Sem grupo padrão',
                'status'            => $status,
                'table_status_text' => self::STATUS_LABELS[$status] ?? 'Outro',
            ];
        }

        return $tickets;
    }

    // =====================================================================
    // Hierarquia de grupos
    // =====================================================================

    /** Nome(s) do grupo base do usuário logado (exibição no cabeçalho) */
    public static function getUserHierarchyNames(?int $userId = null): array
    {
        $uid = (int) ($userId ?: Session::getLoginUserID());
        return $uid > 0 ? self::groupNames(self::getDirectUserGroupIds($uid)) : [];
    }

    /** Grupos do escopo do usuário para o seletor */
    public static function getHierarchyGroupsList(): array
    {
        global $DB;

        $ids = self::getAllowedGroupIds();
        if (empty($ids)) {
            return [];
        }

        $list = [];
        foreach ($DB->request([
            'SELECT' => ['id', 'name', 'completename', 'groups_id'],
            'FROM'   => 'glpi_groups',
            'WHERE'  => ['id' => $ids],
            'ORDER'  => ['completename ASC', 'name ASC'],
        ]) as $row) {
            $list[] = [
                'id'           => (int) $row['id'],
                'name'         => $row['name'],
                'completename' => !empty($row['name']) ? $row['name'] : $row['completename'],
                'parent_id'    => (int) $row['groups_id'],
            ];
        }
        return $list;
    }

    /**
     * Grupos usados na consulta: escopo completo, ou o grupo filtrado + descendentes.
     * Filtro fora do escopo → [] (sem dados).
     */
    private static function resolveScope(?int $rootGroupId): array
    {
        $allowed = self::getAllowedGroupIds();
        if (empty($rootGroupId)) {
            return $allowed;
        }
        if (!in_array((int) $rootGroupId, $allowed, true)) {
            return [];
        }
        return self::expandDescendants([(int) $rootGroupId]);
    }

    private static function getAllowedGroupIds(): array
    {
        global $DB;

        if (self::$allowedGroupIds !== null) {
            return self::$allowedGroupIds;
        }

        if (self::isAdmin()) {
            $ids = [];
            foreach ($DB->request(['SELECT' => ['id'], 'FROM' => 'glpi_groups']) as $row) {
                $ids[] = (int) $row['id'];
            }
            return self::$allowedGroupIds = $ids;
        }

        $base = self::getDirectUserGroupIds((int) Session::getLoginUserID());
        return self::$allowedGroupIds = empty($base) ? [] : self::expandDescendants($base);
    }

    private static function isAdmin(): bool
    {
        return Session::haveRight('config', UPDATE);
    }

    /** Grupo padrão do usuário; sem padrão → todos os grupos em que é membro */
    private static function getDirectUserGroupIds(int $uid): array
    {
        global $DB;

        if ($uid <= 0) {
            return [];
        }

        $user = $DB->request([
            'SELECT' => ['groups_id'],
            'FROM'   => 'glpi_users',
            'WHERE'  => ['id' => $uid],
        ])->current();

        if (!empty($user['groups_id'])) {
            return [(int) $user['groups_id']];
        }

        $ids = [];
        foreach ($DB->request([
            'SELECT' => ['groups_id'],
            'FROM'   => 'glpi_groups_users',
            'WHERE'  => ['users_id' => $uid],
        ]) as $row) {
            if ((int) $row['groups_id'] > 0) {
                $ids[] = (int) $row['groups_id'];
            }
        }
        return array_values(array_unique($ids));
    }

    /** Grupos informados + todos os descendentes (via glpi_groups.groups_id) */
    private static function expandDescendants(array $baseIds): array
    {
        global $DB;

        $all   = array_fill_keys($baseIds, true);
        $queue = $baseIds;

        while (!empty($queue)) {
            $next = [];
            foreach ($DB->request([
                'SELECT' => ['id'],
                'FROM'   => 'glpi_groups',
                'WHERE'  => ['groups_id' => $queue],
            ]) as $child) {
                $cid = (int) $child['id'];
                if (!isset($all[$cid])) {
                    $all[$cid] = true;
                    $next[]    = $cid;
                }
            }
            $queue = $next;
        }

        return array_keys($all);
    }

    private static function groupNames(array $ids): array
    {
        global $DB;

        if (empty($ids)) {
            return [];
        }

        $names = [];
        foreach ($DB->request([
            'SELECT' => ['name'],
            'FROM'   => 'glpi_groups',
            'WHERE'  => ['id' => $ids],
            'ORDER'  => ['name ASC'],
        ]) as $row) {
            $label = trim((string) $row['name']);
            if ($label !== '') {
                $names[$label] = $label;
            }
        }
        return array_values($names);
    }

    // =====================================================================
    // Helpers — chamados
    // =====================================================================

    /** WHERE base: não excluído + entidade + grupo requerente dentro do escopo */
    private static function ticketWhere(array $groupIds): array
    {
        $scope = empty($groupIds)
            ? new QueryExpression('1 = 0')
            : ['t.id' => new QuerySubQuery([
                'SELECT'   => 'tickets_id',
                'DISTINCT' => true,
                'FROM'     => 'glpi_groups_tickets',
                'WHERE'    => ['type' => self::ACTOR_REQUESTER, 'groups_id' => $groupIds],
            ])];

        return array_merge(
            ['t.is_deleted' => 0, $scope],
            getEntitiesRestrictCriteria('t')
        );
    }

    /** [status => quantidade] em uma única query */
    private static function countByStatus(array $where): array
    {
        global $DB;

        $counts = [];
        foreach ($DB->request([
            'SELECT'  => ['t.status', new QueryExpression('COUNT(*) AS `cpt`')],
            'FROM'    => 'glpi_tickets AS t',
            'WHERE'   => $where,
            'GROUPBY' => ['t.status'],
        ]) as $row) {
            $counts[(int) $row['status']] = (int) $row['cpt'];
        }
        return $counts;
    }

    /** Chamados criados por dia, últimos 30 dias (dias sem chamado = 0) */
    private static function trendLast30Days(array $where): array
    {
        global $DB;

        $series = [];
        for ($i = 29; $i >= 0; $i--) {
            $ts = strtotime("today -{$i} days");
            $series[date('Y-m-d', $ts)] = ['dia' => date('d/m', $ts), 'total' => 0];
        }

        foreach ($DB->request([
            'SELECT'  => [
                new QueryExpression('DATE(`t`.`date`) AS `day`'),
                new QueryExpression('COUNT(*) AS `total`'),
            ],
            'FROM'    => 'glpi_tickets AS t',
            'WHERE'   => array_merge($where, [['t.date' => ['>=', array_key_first($series) . ' 00:00:00']]]),
            'GROUPBY' => ['day'],
        ]) as $row) {
            if (isset($series[$row['day']])) {
                $series[$row['day']]['total'] = (int) $row['total'];
            }
        }

        return array_values($series);
    }

    /** Contagem mensal dos últimos 6 meses por coluna (date|solvedate) */
    private static function monthlySeries(array $where, string $column, bool $onlyDone): array
    {
        global $DB;

        $series = [];
        $firstOfMonth = strtotime(date('Y-m-01'));
        for ($i = 5; $i >= 0; $i--) {
            $ym = date('Y-m', strtotime("-{$i} months", $firstOfMonth));
            $series[$ym] = ['mes_ano' => $ym, 'total' => 0];
        }

        $extra = [["t.$column" => ['>=', array_key_first($series) . '-01 00:00:00']]];
        if ($onlyDone) {
            $extra[] = ['t.status' => self::ST_DONE];
        }

        foreach ($DB->request([
            'SELECT'  => [
                new QueryExpression("DATE_FORMAT(`t`.`$column`, '%Y-%m') AS `ym`"),
                new QueryExpression('COUNT(*) AS `total`'),
            ],
            'FROM'    => 'glpi_tickets AS t',
            'WHERE'   => array_merge($where, $extra),
            'GROUPBY' => ['ym'],
        ]) as $row) {
            if (isset($series[$row['ym']])) {
                $series[$row['ym']]['total'] = (int) $row['total'];
            }
        }

        return array_values($series);
    }

    private static function topCategories(array $where): array
    {
        global $DB;

        $data = [];
        foreach ($DB->request([
            'SELECT'    => [
                new QueryExpression("IFNULL(`c`.`completename`, 'Sem categoria') AS `nome`"),
                new QueryExpression('COUNT(`t`.`id`) AS `total`'),
            ],
            'FROM'      => 'glpi_tickets AS t',
            'LEFT JOIN' => [
                'glpi_itilcategories AS c' => ['ON' => ['c' => 'id', 't' => 'itilcategories_id']],
            ],
            'WHERE'   => $where,
            'GROUPBY' => ['t.itilcategories_id', 'c.completename'],
            'ORDER'   => ['total DESC'],
            'LIMIT'   => self::TOP_CATEGORIES,
        ]) as $row) {
            $data[] = ['nome' => $row['nome'], 'total' => (int) $row['total']];
        }
        return $data;
    }

    /**
     * Pessoas requerentes com mais chamados no escopo (gráfico "por pessoa" e ranking).
     * Formato: [user_id, pessoa, avatar, grupos_requerentes, total]
     */
    private static function requesterStats(array $where): array
    {
        global $DB;

        $iterator = $DB->request([
            'SELECT' => [
                'u.id AS user_id',
                new QueryExpression("TRIM(CONCAT(IFNULL(`u`.`firstname`, `u`.`name`), ' ', IFNULL(`u`.`realname`, ''))) AS `pessoa`"),
                new QueryExpression("UPPER(CONCAT(LEFT(IFNULL(`u`.`firstname`, `u`.`name`), 1), LEFT(IFNULL(`u`.`realname`, ''), 1))) AS `avatar`"),
                new QueryExpression("COALESCE(NULLIF(`g_def`.`name`, ''), 'Sem grupo padrão') AS `grupos_requerentes`"),
                new QueryExpression('COUNT(DISTINCT `t`.`id`) AS `total`'),
            ],
            'FROM'       => 'glpi_tickets AS t',
            'INNER JOIN' => [
                'glpi_tickets_users AS tu' => ['ON' => ['tu' => 'tickets_id', 't' => 'id']],
                'glpi_users AS u'          => ['ON' => ['u' => 'id', 'tu' => 'users_id']],
            ],
            'LEFT JOIN' => [
                'glpi_groups AS g_def' => ['ON' => ['g_def' => 'id', 'u' => 'groups_id']],
            ],
            'WHERE'   => array_merge($where, ['tu.type' => self::ACTOR_REQUESTER]),
            'GROUPBY' => ['u.id', 'u.firstname', 'u.name', 'u.realname', 'g_def.name'],
            'ORDER'   => ['total DESC', 'pessoa ASC'],
            'LIMIT'   => self::PEOPLE_LIMIT,
        ]);

        $rows = [];
        foreach ($iterator as $row) {
            $uid    = (int) $row['user_id'];
            $rows[] = [
                'user_id'            => $uid,
                'pessoa'             => $row['pessoa'] ?: ('Usuário #' . $uid),
                'avatar'             => $row['avatar'] ?: 'U',
                'grupos_requerentes' => $row['grupos_requerentes'] ?: 'Sem grupo padrão',
                'total'              => (int) $row['total'],
            ];
        }
        return $rows;
    }

    /** [requerentes por chamado, grupos padrão dos requerentes por chamado] */
    private static function requestersByTicket(array $ticketIds): array
    {
        global $DB;

        $names  = [];
        $groups = [];

        foreach ($DB->request([
            'SELECT' => [
                'tu.tickets_id',
                new QueryExpression("TRIM(CONCAT(IFNULL(`u`.`firstname`, `u`.`name`), ' ', IFNULL(`u`.`realname`, ''))) AS `req_name`"),
                new QueryExpression("COALESCE(NULLIF(`g_def`.`name`, ''), 'Sem grupo padrão') AS `def_group_name`"),
            ],
            'FROM'       => 'glpi_tickets_users AS tu',
            'INNER JOIN' => [
                'glpi_users AS u' => ['ON' => ['u' => 'id', 'tu' => 'users_id']],
            ],
            'LEFT JOIN' => [
                'glpi_groups AS g_def' => ['ON' => ['g_def' => 'id', 'u' => 'groups_id']],
            ],
            'WHERE' => ['tu.tickets_id' => $ticketIds, 'tu.type' => self::ACTOR_REQUESTER],
        ]) as $row) {
            $tid  = (int) $row['tickets_id'];
            $name = trim((string) $row['req_name']);
            $grp  = trim((string) $row['def_group_name']);
            if ($name !== '') {
                $names[$tid][$name] = $name;
            }
            if ($grp !== '') {
                $groups[$tid][$grp] = $grp;
            }
        }

        return [
            array_map('array_values', $names),
            array_map('array_values', $groups),
        ];
    }
}
