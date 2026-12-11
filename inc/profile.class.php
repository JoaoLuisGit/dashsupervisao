<?php

/**
 * Plugin DashSupervisao - Direitos por perfil
 *
 * Adiciona a aba "Dashboard Supervisão" em Administração > Perfis,
 * com o direito "Ler" (plugin_dashsupervisao_dashboard).
 */
class PluginDashsupervisaoProfile extends CommonGLPI
{
    public const RIGHT_NAME = 'plugin_dashsupervisao_dashboard';

    public static $rightname = 'profile';

    public static function getTypeName($nb = 0)
    {
        return __('Dashboard Supervisão', 'dashsupervisao');
    }

    public static function getIcon()
    {
        return 'ti ti-chart-dots';
    }

    /** Direitos exibidos na matriz do perfil */
    public static function getAllRights(): array
    {
        return [
            [
                'itemtype' => self::class,
                'label'    => __('Dashboard Supervisão', 'dashsupervisao'),
                'field'    => self::RIGHT_NAME,
                'rights'   => [READ => __('Read')],
            ],
        ];
    }

    public function getTabNameForItem(CommonGLPI $item, $withtemplate = 0)
    {
        if ($item instanceof Profile && $item->getField('interface') === 'central') {
            return self::createTabEntry(self::getTypeName());
        }
        return '';
    }

    public static function displayTabContentForItem(CommonGLPI $item, $tabnum = 1, $withtemplate = 0)
    {
        if ($item instanceof Profile) {
            self::showForProfile((int) $item->getID());
        }
        return true;
    }

    public static function showForProfile(int $profileId): void
    {
        $profile = new Profile();
        if (!$profile->getFromDB($profileId)) {
            return;
        }

        $canedit = Session::haveRight('profile', UPDATE);

        echo "<div class='spaced'>";
        if ($canedit) {
            echo "<form method='post' action='" . htmlspecialchars($profile->getFormURL(), ENT_QUOTES) . "'>";
        }

        $profile->displayRightsChoiceMatrix(self::getAllRights(), [
            'canedit'       => $canedit,
            'default_class' => 'tab_bg_2',
            'title'         => __('Dashboard Supervisão', 'dashsupervisao'),
        ]);

        if ($canedit) {
            echo "<div class='text-center mt-2'>";
            echo Html::hidden('id', ['value' => $profileId]);
            echo Html::submit(_sx('button', 'Save'), ['name' => 'update', 'class' => 'btn btn-primary']);
            echo "</div>";
            Html::closeForm();
        }
        echo "</div>";
    }

    // ==================== Instalação ====================

    /** Cria o direito em todos os perfis (0) e libera Ler para o perfil atual */
    public static function install(): void
    {
        if (countElementsInTable('glpi_profilerights', ['name' => self::RIGHT_NAME]) > 0) {
            return; // já instalado: mantém o que foi configurado nos perfis
        }

        ProfileRight::addProfileRights([self::RIGHT_NAME]);

        $activeProfile = (int) ($_SESSION['glpiactiveprofile']['id'] ?? 0);
        if ($activeProfile > 0) {
            ProfileRight::updateProfileRights($activeProfile, [self::RIGHT_NAME => READ]);
            $_SESSION['glpiactiveprofile'][self::RIGHT_NAME] = READ;
        }
    }

    public static function uninstall(): void
    {
        ProfileRight::deleteProfileRights([self::RIGHT_NAME]);
        unset($_SESSION['glpiactiveprofile'][self::RIGHT_NAME]);
    }
}
