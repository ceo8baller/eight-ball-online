<?php
/**
 * 8Ballers: automatic forum topics (for example "New team: ...")
 * Goes in the forum folder, next to mcp.php.
 * Only the game server can use it: every message must be signed with the private key that the Mod MCP also uses.
 * Opening this page in a browser does nothing.
 */

// ---------- Settings you can change ----------
$post_as = 2;                                   // the member who posts (the number after uid= on their profile)
$post_in = array('teams' => 7);                 // the forum to post in (the number after fid= in its address)

define('IN_MYBB', 1);
define('NO_ONLINE', 1);
define('THIS_SCRIPT', 'teampost.php');
ob_start();

function tp_out($code, $data)
{
	while (ob_get_level() > 0)
	{
		ob_end_clean();
	}
	http_response_code($code);
	header('Content-Type: application/json; charset=utf-8');
	header('Cache-Control: no-store');
	header('X-Content-Type-Options: nosniff');
	echo json_encode($data);
	exit;
}

// ---------- Is it really the game server? ----------
if (!isset($_SERVER['REQUEST_METHOD']) || $_SERVER['REQUEST_METHOD'] !== 'POST')
{
	tp_out(404, array('error' => 'Nothing to see here.'));
}
$tp_raw = (string)file_get_contents('php://input', false, null, 0, 30001);
$tp_time = isset($_SERVER['HTTP_X_POST_TIME']) ? (string)$_SERVER['HTTP_X_POST_TIME'] : '';
$tp_sign = isset($_SERVER['HTTP_X_POST_SIGN']) ? (string)$_SERVER['HTTP_X_POST_SIGN'] : '';
$tp_key = trim((string)@file_get_contents('/etc/8ballers-mcp.key'));
if (strlen($tp_key) < 32)
{
	tp_out(500, array('error' => 'the forum cannot read the MCP key'));
}
if (strlen($tp_raw) > 30000 || !ctype_digit($tp_time) || abs(time() - (int)$tp_time) > 300 ||
	!hash_equals(hash_hmac('sha256', 'forumpost.'.$tp_time.'.'.$tp_raw, $tp_key), $tp_sign))
{
	tp_out(403, array('error' => 'the forum did not accept the signature'));
}
$tp_in = json_decode($tp_raw, true);
if (!is_array($tp_in))
{
	tp_out(400, array('error' => 'the message was not readable'));
}

// ---------- Start the forum ----------
chdir(dirname(__FILE__));
require_once './inc/init.php';
require_once MYBB_ROOT.'inc/functions_post.php';
require_once MYBB_ROOT.'inc/functions_user.php';
require_once MYBB_ROOT.'inc/datahandlers/post.php';

$tp_user = get_user((int)$post_as);
$tp_fid = isset($tp_in['forum'], $post_in[$tp_in['forum']]) ? (int)$post_in[$tp_in['forum']] : (int)reset($post_in);
$tp_forum = get_forum($tp_fid);
if (empty($tp_user['uid']))
{
	tp_out(500, array('error' => 'member number '.(int)$post_as.' does not exist on the forum'));
}
if (!$tp_forum || $tp_forum['type'] !== 'f')
{
	tp_out(500, array('error' => 'forum number '.$tp_fid.' does not exist, or it is a category'));
}
if (!empty($tp_in['check']))
{
	tp_out(200, array('ok' => 1, 'name' => $tp_user['username'], 'forum' => $tp_forum['name']));
}

$tp_subject = isset($tp_in['subject']) && is_string($tp_in['subject']) ? trim($tp_in['subject']) : '';
$tp_message = isset($tp_in['message']) && is_string($tp_in['message']) ? trim($tp_in['message']) : '';
$tp_mark = isset($tp_in['mark']) && is_string($tp_in['mark']) ? $tp_in['mark'] : '';
if ($tp_subject === '' || $tp_message === '' || strlen($tp_mark) < 8 || strpos($tp_message, $tp_mark) === false)
{
	tp_out(400, array('error' => 'the message was not complete'));
}

// The same team is never announced twice
$tp_q = $db->simple_select('posts', 'tid', "uid='".(int)$tp_user['uid']."' AND message LIKE '%".$db->escape_string_like($tp_mark)."%'", array('limit' => 1));
$tp_old = (int)$db->fetch_field($tp_q, 'tid');
if ($tp_old > 0)
{
	tp_out(200, array('ok' => 1, 'tid' => $tp_old));
}

// ---------- Make the topic ----------
$mybb->user = array_merge($tp_user, array('ismoderator' => 0));
$mybb->usergroup = usergroup_permissions($tp_user['usergroup'].(empty($tp_user['additionalgroups']) ? '' : ','.$tp_user['additionalgroups']));
$lang->set_language($mybb->settings['bblanguage']);
$lang->load('global');
$lang->load('messages');

$tp_h = new PostDataHandler('insert');
$tp_h->action = 'thread';
$tp_h->admin_override = true;
$tp_h->set_data(array('fid' => $tp_fid, 'subject' => $tp_subject, 'prefix' => 0, 'icon' => 0, 'uid' => (int)$tp_user['uid'],
	'username' => $tp_user['username'], 'message' => $tp_message, 'ipaddress' => my_inet_pton('127.0.0.1'), 'posthash' => '', 'savedraft' => 0,
	'options' => array('signature' => 0, 'subscriptionmethod' => '', 'disablesmilies' => 1)));
if (!$tp_h->validate_thread())
{
	tp_out(500, array('error' => 'the forum refused the topic: '.strip_tags(implode(' ', $tp_h->get_friendly_errors()))));
}
$tp_new = $tp_h->insert_thread();
$tp_tid = isset($tp_new['tid']) ? (int)$tp_new['tid'] : 0;
if ($tp_tid > 0 && (int)$tp_new['visible'] === 0)
{
	// This forum holds new topics for approval: approve the bot's own one
	require_once MYBB_ROOT.'inc/class_moderation.php';
	$tp_mod = new Moderation;
	$tp_mod->approve_threads(array($tp_tid));
}
tp_out(200, array('ok' => 1, 'tid' => $tp_tid));
