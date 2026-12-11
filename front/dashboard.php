<?php

/**
 * Plugin DashSupervisao - Página principal (view)
 * Regra de acesso: PluginDashsupervisaoAccess. Dados via AJAX (public/js/script.js).
 */

require_once __DIR__ . '/../../../inc/includes.php';

Session::checkLoginUser();

global $CFG_GLPI;

if (!PluginDashsupervisaoAccess::canView()) {
    Html::displayRightError();
    exit;
}

$initialUpdatedAt = date('d/m/Y H:i');

$pluginRoot = $CFG_GLPI['root_doc'] . '/plugins/dashsupervisao';

$currentUser  = (int) Session::getLoginUserID();
$userName     = getUserName($currentUser);
$userInitials = '';
if (!empty($userName)) {
    $parts = preg_split('/\s+/u', trim($userName)) ?: [];
    $userInitials = mb_strtoupper(mb_substr($parts[0] ?? '', 0, 1) . mb_substr($parts[1] ?? '', 0, 1));
}
if (empty($userInitials)) {
    $userInitials = 'U';
}

$userGroups = PluginDashsupervisaoDashboard::getUserHierarchyNames($currentUser);
$initialHierarchyText = !empty($userGroups)
    ? implode(', ', $userGroups)
    : 'Sem grupo padrão';

$cacheBust = PLUGIN_DASHSUPERVISAO_VERSION;

?>
<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Dashboard Supervisão GLPI - Visão por Grupo Requerente</title>
    <link href="<?php echo htmlspecialchars($pluginRoot); ?>/vendor/css/bootstrap.min.css" rel="stylesheet">
    <link href="<?php echo htmlspecialchars($pluginRoot); ?>/vendor/css/fontawesome.min.css" rel="stylesheet">
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
    <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;900&family=Share+Tech+Mono&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="<?php echo htmlspecialchars($pluginRoot); ?>/css/style.css?v=<?php echo $cacheBust; ?>">
    <style>
        .page-section:not(.active) {
            display: none !important;
        }

        #ticketsSection:not(.active) #ticketsCustomChartCard {
            display: none !important;
        }

        .tickets-filter-control {
            width: 260px;
            height: 34px;
            background-color: rgba(255, 255, 255, 0.04);
            color: #cbd5e1;
            border: 1px solid rgba(148, 163, 184, 0.35);
            border-radius: 6px;
            font-size: 0.875rem;
            padding: 4px 10px;
            transition: border-color 0.2s ease, background-color 0.2s ease, color 0.2s ease;
            box-shadow: none;
        }

        .tickets-filter-control:hover,
        .tickets-filter-control:focus {
            background-color: rgba(255, 255, 255, 0.07);
            color: #f8fafc;
            border-color: rgba(148, 163, 184, 0.65);
            outline: none;
            box-shadow: none;
        }

        .tickets-filter-control::placeholder {
            color: #94a3b8;
            opacity: 1;
        }

        body:not(.light-theme) .tickets-filter-control option {
            background-color: #161925;
            color: #f8fafc;
        }

        body.light-theme .tickets-filter-control {
            background-color: #ffffff;
            color: #1e293b;
            border-color: #cbd5e1;
        }

        body.light-theme .tickets-filter-control::placeholder {
            color: #64748b;
        }
    </style>
    <script>
        const DASHGLPI_ROOT = <?php echo json_encode($pluginRoot); ?>;
    </script>
</head>
<body data-scope="requester_group">
    <div class="tv-indicator">
        <i class="fas fa-tv"></i> MODO TV ATIVO
    </div>

    <button class="floating-menu-btn" onclick="toggleMenu()">
        <i class="fas fa-bars"></i>
    </button>

    <aside class="sidebar" id="sidebar">
        <div class="sidebar-header">
            <div class="sidebar-logo">
                <i class="fas fa-users-cog"></i>
            </div>
            <div class="sidebar-title">Supervisão GLPI</div>
            <button class="sidebar-close" onclick="toggleMenu()">
                <i class="fas fa-chevron-left"></i>
            </button>
        </div>

        <nav class="menu-nav">
            <a href="#" class="menu-link active" data-page="dashboard" onclick="return showPage('dashboard', this, event);">
                <i class="fas fa-th-large"></i>
                <span>Visão Geral</span>
            </a>
            <a href="#" class="menu-link" data-page="ranking" onclick="return showPage('ranking', this, event);">
                <i class="fas fa-user-plus"></i>
                <span>Ranking de Abertura</span>
            </a>
            <a href="#" class="menu-link" data-page="tickets" onclick="return showPage('tickets', this, event);">
                <i class="fas fa-ticket-alt"></i>
                <span>Chamados do Grupo</span>
            </a>
            <div style="flex: 1;"></div>
            <a href="<?php echo htmlspecialchars($CFG_GLPI['root_doc']); ?>/front/central.php" class="menu-link" title="Voltar ao GLPI">
                <i class="fas fa-arrow-left"></i>
                <span>Voltar ao GLPI</span>
            </a>
        </nav>

        <div class="sidebar-footer">
            <div class="user-profile">
                <div class="user-avatar"><?php echo htmlspecialchars($userInitials); ?></div>
                <div class="user-info">
                    <div class="user-name"><?php echo htmlspecialchars($userName); ?></div>
                    <div class="user-role"><?php echo htmlspecialchars($_SESSION['glpiactiveprofile']['name'] ?? 'Usuário'); ?></div>
                </div>
                <button class="theme-toggle" onclick="toggleTheme()">
                    <i class="fas fa-moon"></i>
                </button>
            </div>
        </div>
    </aside>

    <main class="main-content" id="mainContent">
        <!-- Tela 1: Visão Geral -->
        <div class="page-section active" id="dashboardSection">
            <header class="page-header">
                <div class="page-title-wrapper">
                    <h1>Visão Geral da Supervisão</h1>
                    <div class="page-subtitle">
                        <i class="fas fa-sitemap"></i>
                        <span>Hierarquia: <strong id="hierarchy-summary"><?php echo htmlspecialchars($initialHierarchyText); ?></strong></span>
                        <span style="margin: 0 8px;">|</span>
                        <i class="fas fa-clock"></i>
                        <span>Atualizado: <strong id="clock"><?php echo htmlspecialchars($initialUpdatedAt); ?></strong></span>
                    </div>
                </div>
                <div class="header-actions" style="gap: 10px; display: flex; align-items: center;">
                    <select id="groupFilterSelect" class="form-select form-select-sm" style="min-width: 240px;" onchange="onGroupFilterChange(this.value)">
                        <option value="">Grupo padrão</option>
                    </select>
                    <button class="icon-btn" onclick="toggleTVMode()" title="Modo TV">
                        <i class="fas fa-tv"></i>
                    </button>
                </div>
            </header>

            <!-- Cards Principais -->
            <div class="grid-kpi">
                <div class="glass-card kpi-card glow-success">
                    <div>
                        <span class="kpi-icon success"><i class="fas fa-inbox"></i></span>
                        <div class="kpi-value" id="top-total">0</div>
                    </div>
                    <div class="kpi-label">Total no Grupo</div>
                </div>
                <div class="glass-card kpi-card glow-primary">
                    <div>
                        <span class="kpi-icon primary"><i class="fas fa-folder-open"></i></span>
                        <div class="kpi-value" id="top-abertos">0</div>
                    </div>
                    <div class="kpi-label">Novos / Abertos</div>
                </div>
                <div class="glass-card kpi-card glow-warning">
                    <div>
                        <span class="kpi-icon warning"><i class="fas fa-tasks"></i></span>
                        <div class="kpi-value" id="top-andamento">0</div>
                    </div>
                    <div class="kpi-label">Em Andamento</div>
                </div>
                <div class="glass-card kpi-card glow-warning">
                    <div>
                        <span class="kpi-icon warning"><i class="fas fa-pause-circle"></i></span>
                        <div class="kpi-value" id="top-pendentes">0</div>
                    </div>
                    <div class="kpi-label">Pendentes</div>
                </div>
            </div>

            <!-- Indicadores Complementares -->
            <div class="grid-detail" style="grid-template-columns: repeat(3, 1fr);">
                <div class="glass-card detail-card glow-primary">
                    <div class="detail-card-header">
                        <span class="kpi-icon primary"><i class="fas fa-check-circle"></i></span>
                    </div>
                    <div class="detail-value" id="bot-resolvidos">0</div>
                    <div class="detail-label">Resolvidos</div>
                </div>
                <div class="glass-card detail-card glow-success">
                    <div class="detail-card-header">
                        <span class="kpi-icon success"><i class="fas fa-lock"></i></span>
                    </div>
                    <div class="detail-value" id="bot-fechados">0</div>
                    <div class="detail-label">Fechados</div>
                </div>
                <div class="glass-card detail-card glow-success">
                    <div class="detail-card-header">
                        <span class="kpi-icon success"><i class="fas fa-percentage"></i></span>
                    </div>
                    <div class="detail-value" id="top-taxa">0%</div>
                    <div class="detail-label">Taxa de Conclusão</div>
                </div>
            </div>

            <!-- Gráficos -->
            <div class="grid-charts">
                <div class="glass-card chart-card">
                    <div class="chart-header">
                        <h3 class="chart-title">Fluxo de Criação no Grupo</h3>
                        <span style="font-size: 0.8rem; color: var(--text-muted);">Últimos 30 dias</span>
                    </div>
                    <div class="chart-container"><canvas id="lineChart"></canvas></div>
                </div>
                <div class="glass-card chart-card">
                    <div class="chart-header">
                        <h3 class="chart-title">Categorias que Mais se Repetem</h3>
                    </div>
                    <div class="chart-container"><canvas id="barChart"></canvas></div>
                </div>
                <div class="glass-card chart-card" style="grid-column: span 2;">
                    <div class="chart-header">
                        <h3 class="chart-title">Abertos vs Solucionados (Últimos 6 Meses)</h3>
                    </div>
                    <div class="chart-container"><canvas id="monthlyChart"></canvas></div>
                </div>
            </div>

            <!-- Detalhamento: Pessoa Requerente e Grupo Requerente -->
            <div class="glass-card table-card">
                <div class="table-header">
                    <h3 class="table-title">Detalhamento por Pessoa e Grupo Requerente</h3>
                </div>
                <div class="table-responsive">
                    <table class="custom-table">
                        <thead>
                            <tr>
                                <th>Pessoa (Requerente)</th>
                                <th>Grupo Requerente Atribuído</th>
                                <th style="text-align: right;">Chamados Abertos</th>
                            </tr>
                        </thead>
                        <tbody id="opened-by-user-body">
                            <tr>
                                <td colspan="3" style="text-align: center; padding: 24px;">Carregando...</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- Atividade Recente do Grupo -->
            <div class="glass-card table-card">
                <div class="table-header">
                    <h3 class="table-title">Atividade Recente do Grupo</h3>
                    <a href="#" class="table-link" onclick="return showPage('tickets', null, event);">
                        Ver Todos os Chamados
                    </a>
                </div>
                <div class="table-responsive">
                    <table class="custom-table">
                        <thead>
                            <tr>
                                <th>Status</th>
                                <th>ID &amp; Título</th>
                                <th>Pessoa Requerente</th>
                                <th>Grupo Requerente</th>
                                <th>Categoria</th>
                                <th>Criado</th>
                            </tr>
                        </thead>
                        <tbody id="recent-tickets-body">
                            <tr>
                                <td colspan="6" style="text-align: center; padding: 30px;">Carregando...</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <!-- Tela 2: Ranking de Abertura -->
        <div class="page-section" id="rankingSection">
            <header class="page-header">
                <div class="page-title-wrapper">
                    <h1>Ranking de Abertura de Chamados</h1>
                    <div class="page-subtitle">
                        <i class="fas fa-user-plus"></i>
                        <span>Quem mais abriu chamados na hierarquia do grupo requerente</span>
                    </div>
                </div>
            </header>
            <div class="row g-4">
                <div class="col-lg-8">
                    <div class="glass-card h-100">
                        <div class="chart-header">
                            <h3 class="chart-title">Maiores Solicitantes do Grupo</h3>
                        </div>
                        <div id="leaderboard-container" class="leaderboard-container mt-3"></div>
                    </div>
                </div>
                <div class="col-lg-4">
                    <div class="glass-card text-center mb-4" style="border-color: var(--gold) !important;">
                        <i class="fas fa-crown fa-3x mb-3" style="color: var(--warning);"></i>
                        <h5 style="color: var(--text-main);">Maior Solicitante</h5>
                        <h2 id="top-tech-name" class="fw-bold mt-2" style="color: var(--text-main);">--</h2>
                        <p style="color: var(--text-sec); font-size: 0.85rem;">Maior volume de chamados abertos</p>
                    </div>
                </div>
            </div>
        </div>

        <!-- Tela 3: Chamados do Grupo -->
        <div class="page-section" id="ticketsSection">
            <header class="page-header" style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 16px;">
                <h1>Chamados do Grupo</h1>

                <div style="display: flex; align-items: center; gap: 10px; margin-left: auto; flex-wrap: wrap;">
                    <!-- Botão de Exportação em PDF -->
                    <button
                        type="button"
                        class="tickets-filter-control d-flex justify-content-center align-items-center gap-2"
                        id="exportTicketsPdfBtn"
                        onclick="exportTicketsAndChartToPdf()"
                        style="width: auto; padding: 4px 14px; cursor: pointer;"
                        title="Exportar chamados filtrados e gráfico em PDF"
                    >
                        <i class="fas fa-file-pdf" style="color: #f87171;"></i>
                        <span>Exportar PDF</span>
                    </button>

                    <!-- Seletor Principal: "Selecione seu filtro" -->
                    <div id="masterFiltersDropdown" style="position: relative; width: 260px;">
                        <button
                            type="button"
                            class="tickets-filter-control d-flex justify-content-between align-items-center"
                            id="masterFiltersBtn"
                            onclick="toggleMasterFiltersMenu(event)"
                            style="text-align: left;"
                        >
                            <span id="masterFiltersLabel" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">Selecione seu filtro</span>
                            <i class="fas fa-chevron-down ms-2" style="font-size: 0.72rem;"></i>
                        </button>

                        <div
                            id="masterFiltersMenu"
                            onclick="event.stopPropagation()"
                            style="display: none; position: absolute; top: calc(100% + 6px); right: 0; width: 288px; max-height: 440px; overflow-y: auto; z-index: 9998; background: #121622; color: #f8fafc; border: 1px solid rgba(255,255,255,0.16); border-radius: 10px; padding: 12px; box-shadow: 0 14px 30px rgba(0,0,0,0.55);"
                        >
                            <div style="display: flex; justify-content: space-between; align-items: center; padding-bottom: 8px; margin-bottom: 10px; border-bottom: 1px solid rgba(255,255,255,0.1); font-size: 0.76rem;">
                                <span style="opacity: 0.75;">Filtros disponíveis</span>
                                <a href="#" onclick="clearAllTicketFilters(event)" style="color: #f87171; text-decoration: none;">Limpar tudo</a>
                            </div>

                            <div style="display: flex; flex-direction: column; gap: 8px;">
                                <!-- 1. Seletor de Grupos Requerentes -->
                                <div id="requesterGroupsDropdown" style="position: relative; width: 100%;">
                                    <button
                                        type="button"
                                        class="tickets-filter-control d-flex justify-content-between align-items-center"
                                        id="requesterGroupsFilterBtn"
                                        onclick="toggleRequesterGroupsMenu(event)"
                                        style="width: 100%; text-align: left;"
                                    >
                                        <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">Grupos Requerentes (Todos)</span>
                                        <i class="fas fa-chevron-down ms-2" style="font-size: 0.72rem;"></i>
                                    </button>
                                    <div
                                        id="requesterGroupsFilterMenu"
                                        style="display: none; position: absolute; top: calc(100% + 4px); right: 0; width: 100%; max-height: 240px; overflow-y: auto; z-index: 9999; background: #161925; color: #f8fafc; border: 1px solid rgba(255,255,255,0.16); border-radius: 8px; padding: 10px; box-shadow: 0 10px 25px rgba(0,0,0,0.45);"
                                    >
                                        <div style="display: flex; justify-content: space-between; align-items: center; padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px solid rgba(255,255,255,0.1); font-size: 0.78rem;">
                                            <a href="#" onclick="setAllRequesterGroups(true, event)" style="color: #60a5fa; text-decoration: none;">Selecionar todos</a>
                                            <a href="#" onclick="setAllRequesterGroups(false, event)" style="color: #f87171; text-decoration: none;">Limpar</a>
                                        </div>
                                        <div id="requesterGroupsCheckboxList">
                                            <div style="font-size: 0.82rem; opacity: 0.75; padding: 2px 4px;">Carregando grupos...</div>
                                        </div>
                                    </div>
                                </div>

                                <!-- 2. Filtro por Pessoa Requerente -->
                                <select
                                    id="ticketRequesterFilterSelect"
                                    class="tickets-filter-control"
                                    style="width: 100%;"
                                    onchange="onTicketRequesterChange(this.value)"
                                >
                                    <option value="">Todas as pessoas requerentes</option>
                                </select>

                                <!-- 3. Busca por Título -->
                                <input
                                    type="search"
                                    id="ticketTitleSearchInput"
                                    class="tickets-filter-control"
                                    style="width: 100%;"
                                    placeholder="Pesquisar chamado por título..."
                                    oninput="onTicketTitleSearch(this.value)"
                                >

                                <!-- 4. Seletor de Status (múltipla seleção) -->
                                <div id="ticketStatusDropdown" style="position: relative; width: 100%;">
                                    <button
                                        type="button"
                                        class="tickets-filter-control d-flex justify-content-between align-items-center"
                                        id="ticketStatusFilterBtn"
                                        onclick="toggleTicketStatusMenu(event)"
                                        style="width: 100%; text-align: left;"
                                    >
                                        <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">Status (Todos)</span>
                                        <i class="fas fa-chevron-down ms-2" style="font-size: 0.72rem;"></i>
                                    </button>
                                    <div
                                        id="ticketStatusFilterMenu"
                                        style="display: none; position: absolute; top: calc(100% + 4px); right: 0; width: 100%; max-height: 240px; overflow-y: auto; z-index: 9999; background: #161925; color: #f8fafc; border: 1px solid rgba(255,255,255,0.16); border-radius: 8px; padding: 10px; box-shadow: 0 10px 25px rgba(0,0,0,0.45);"
                                    >
                                        <div style="display: flex; justify-content: space-between; align-items: center; padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px solid rgba(255,255,255,0.1); font-size: 0.78rem;">
                                            <a href="#" onclick="setAllTicketStatuses(true, event)" style="color: #60a5fa; text-decoration: none;">Selecionar todos</a>
                                            <a href="#" onclick="setAllTicketStatuses(false, event)" style="color: #f87171; text-decoration: none;">Limpar</a>
                                        </div>
                                        <div id="ticketStatusCheckboxList">
                                            <div style="font-size: 0.82rem; opacity: 0.75; padding: 2px 4px;">Carregando status...</div>
                                        </div>
                                    </div>
                                </div>

                                <!-- 5. Seletor de Data (Atalhos + Intervalo até 3 meses) -->
                                <div id="ticketDateDropdown" style="position: relative; width: 100%;">
                                    <button
                                        type="button"
                                        class="tickets-filter-control d-flex justify-content-between align-items-center"
                                        id="ticketDateFilterBtn"
                                        onclick="toggleTicketDateMenu(event)"
                                        style="width: 100%; text-align: left;"
                                    >
                                        <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">Data (Todas)</span>
                                        <i class="fas fa-chevron-down ms-2" style="font-size: 0.72rem;"></i>
                                    </button>
                                    <div
                                        id="ticketDateFilterMenu"
                                        onclick="event.stopPropagation()"
                                        style="display: none; position: absolute; top: calc(100% + 4px); right: 0; width: 264px; max-height: 360px; overflow-y: auto; z-index: 9999; background: #161925; color: #f8fafc; border: 1px solid rgba(255,255,255,0.16); border-radius: 8px; padding: 10px; box-shadow: 0 10px 25px rgba(0,0,0,0.45);"
                                    >
                                        <div style="font-size: 0.75rem; opacity: 0.75; margin-bottom: 6px;">Períodos rápidos</div>
                                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 10px;">
                                            <button type="button" id="datePreset_all" onclick="setTicketDatePreset('all', event)" style="font-size: 0.78rem; padding: 4px 6px; border-radius: 5px; border: 1px solid rgba(148,163,184,0.35); background: rgba(59,130,246,0.22); color: #f8fafc; cursor: pointer;">Todos</button>
                                            <button type="button" id="datePreset_day" onclick="setTicketDatePreset('day', event)" style="font-size: 0.78rem; padding: 4px 6px; border-radius: 5px; border: 1px solid rgba(148,163,184,0.35); background: rgba(255,255,255,0.04); color: #cbd5e1; cursor: pointer;">Do dia</button>
                                            <button type="button" id="datePreset_week" onclick="setTicketDatePreset('week', event)" style="font-size: 0.78rem; padding: 4px 6px; border-radius: 5px; border: 1px solid rgba(148,163,184,0.35); background: rgba(255,255,255,0.04); color: #cbd5e1; cursor: pointer;">Da semana</button>
                                            <button type="button" id="datePreset_month" onclick="setTicketDatePreset('month', event)" style="font-size: 0.78rem; padding: 4px 6px; border-radius: 5px; border: 1px solid rgba(148,163,184,0.35); background: rgba(255,255,255,0.04); color: #cbd5e1; cursor: pointer;">Do mês</button>
                                        </div>

                                        <div style="padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.1);">
                                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                                                <span style="font-size: 0.75rem; opacity: 0.75;">Intervalo personalizado (máx. 3 meses)</span>
                                                <a href="#" onclick="setTicketDatePreset('all', event)" style="font-size: 0.75rem; color: #f87171; text-decoration: none;">Limpar</a>
                                            </div>

                                            <label for="ticketDateStartInput" style="display: block; font-size: 0.74rem; color: #cbd5e1; margin-bottom: 2px;">Data inicial</label>
                                            <input
                                                type="date"
                                                id="ticketDateStartInput"
                                                onchange="onTicketCustomDateChange('start', this.value)"
                                                style="width: 100%; height: 30px; font-size: 0.8rem; padding: 2px 8px; margin-bottom: 8px; border-radius: 5px; border: 1px solid rgba(148,163,184,0.35); background: rgba(255,255,255,0.05); color: #f8fafc; color-scheme: dark;"
                                            >

                                            <label for="ticketDateEndInput" style="display: block; font-size: 0.74rem; color: #cbd5e1; margin-bottom: 2px;">Data final</label>
                                            <input
                                                type="date"
                                                id="ticketDateEndInput"
                                                onchange="onTicketCustomDateChange('end', this.value)"
                                                style="width: 100%; height: 30px; font-size: 0.8rem; padding: 2px 8px; border-radius: 5px; border: 1px solid rgba(148,163,184,0.35); background: rgba(255,255,255,0.05); color: #f8fafc; color-scheme: dark;"
                                            >

                                            <div id="ticketDateRangeWarning" style="display: none; margin-top: 6px; font-size: 0.73rem; color: #fbbf24; line-height: 1.25;"></div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </header>

            <div class="glass-card table-card">
                <div class="table-responsive">
                    <table class="custom-table">
                        <thead>
                            <tr>
                                <th style="cursor: pointer; user-select: none; white-space: nowrap;" onclick="toggleTicketIdSort()" title="Ordenar por ID (mais recente / mais antigo)">
                                    ID <i id="idSortIcon" class="fas fa-sort-down ms-1"></i>
                                </th>
                                <th style="cursor: pointer; user-select: none; white-space: nowrap;" onclick="toggleTicketTitleSort()" title="Ordenar por Título (A-Z / Z-A)">
                                    Título <i id="titleSortIcon" class="fas fa-sort ms-1"></i>
                                </th>
                                <th>Pessoa Requerente</th>
                                <th>Grupo Requerente</th>
                                <th>Categoria</th>
                                <th>Status</th>
                                <th>Data</th>
                            </tr>
                        </thead>
                        <tbody id="tickets-full-body"></tbody>
                    </table>
                </div>
            </div>

            <!-- Construtor e Personalização de Gráficos dos Chamados Filtrados -->
            <div class="glass-card mt-4" id="ticketsCustomChartCard">
                <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
                    <div>
                        <h3 class="chart-title mb-1">Gráfico Personalizado dos Chamados</h3>
                        <div id="customChartSubtitle" style="font-size: 0.8rem; color: var(--text-muted);">
                            Baseado nos chamados filtrados na tela
                        </div>
                    </div>
                    <span id="customChartCountBadge" class="badge bg-primary" style="font-size: 0.8rem; padding: 6px 10px;">
                        0 chamados
                    </span>
                </div>

                <!-- Controles de Personalização -->
                <div class="row g-2 mb-3">
                    <div class="col-sm-6 col-lg-3">
                        <label for="customChartDimension" style="display: block; font-size: 0.75rem; color: var(--text-sec); margin-bottom: 4px;">
                            Agrupar por
                        </label>
                        <select id="customChartDimension" class="tickets-filter-control" style="width: 100%;" onchange="onCustomChartConfigChange()">
                            <option value="status">Status</option>
                            <option value="requester_group">Grupo Requerente</option>
                            <option value="requester_name">Pessoa Requerente</option>
                            <option value="category">Categoria</option>
                            <option value="date">Data (Dia)</option>
                        </select>
                    </div>

                    <div class="col-sm-6 col-lg-3">
                        <label for="customChartType" style="display: block; font-size: 0.75rem; color: var(--text-sec); margin-bottom: 4px;">
                            Tipo de gráfico
                        </label>
                        <select id="customChartType" class="tickets-filter-control" style="width: 100%;" onchange="onCustomChartConfigChange()">
                            <option value="bar">Colunas (Barras)</option>
                            <option value="horizontalBar">Barras Horizontais</option>
                            <option value="line">Linha</option>
                            <option value="doughnut">Rosca (Doughnut)</option>
                            <option value="pie">Pizza</option>
                        </select>
                    </div>

                    <div class="col-sm-6 col-lg-3">
                        <label for="customChartPalette" style="display: block; font-size: 0.75rem; color: var(--text-sec); margin-bottom: 4px;">
                            Paleta de cores
                        </label>
                        <select id="customChartPalette" class="tickets-filter-control" style="width: 100%;" onchange="onCustomChartConfigChange()">
                            <option value="glpi">GLPI (Azul e Verde)</option>
                            <option value="ocean">Oceano (Azul e Ciano)</option>
                            <option value="sunset">Pôr do Sol (Âmbar e Coral)</option>
                            <option value="vibrant">Vibrante (Multicolorido)</option>
                        </select>
                    </div>

                    <div class="col-sm-6 col-lg-3">
                        <label for="customChartLimit" style="display: block; font-size: 0.75rem; color: var(--text-sec); margin-bottom: 4px;">
                            Quantidade de itens
                        </label>
                        <select id="customChartLimit" class="tickets-filter-control" style="width: 100%;" onchange="onCustomChartConfigChange()">
                            <option value="5">Top 5</option>
                            <option value="8" selected>Top 8</option>
                            <option value="12">Top 12</option>
                            <option value="0">Todos</option>
                        </select>
                    </div>
                </div>

                <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3" style="font-size: 0.8rem; color: var(--text-sec);">
                    <label class="d-inline-flex align-items-center gap-2" style="cursor: pointer; margin: 0;">
                        <input
                            type="checkbox"
                            id="customChartShowLegend"
                            class="form-check-input"
                            style="margin: 0;"
                            checked
                            onchange="onCustomChartConfigChange()"
                        >
                        <span>Exibir legenda</span>
                    </label>
                    <button
                        type="button"
                        onclick="resetCustomChartConfig()"
                        style="background: transparent; border: 1px solid rgba(148, 163, 184, 0.35); color: #cbd5e1; border-radius: 6px; padding: 3px 10px; font-size: 0.78rem; cursor: pointer;"
                    >
                        Restaurar padrão
                    </button>
                </div>

                <div class="chart-container" style="min-height: 290px; height: 290px; position: relative;">
                    <canvas id="ticketsCustomChart"></canvas>
                </div>
            </div>
        </div>
    </main>

    <script src="<?php echo htmlspecialchars($pluginRoot); ?>/vendor/js/chart.umd.min.js"></script>
    <script src="<?php echo htmlspecialchars($pluginRoot); ?>/js/script.js?v=<?php echo $cacheBust; ?>"></script>
</body>
</html>