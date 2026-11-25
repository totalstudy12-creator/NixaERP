<?php

namespace App\Services\Publishers;

use Abraham\TwitterOAuth\TwitterOAuth;
use App\Models\SocialAccount;
use App\Models\SocialPost;
use App\Services\SocialPublisherInterface;

class TwitterPublisher implements SocialPublisherInterface
{
    protected ?string $lastExternalId = null;

    public function publish(SocialPost $post, SocialAccount $account): bool
    {
        try {
            $connection = new TwitterOAuth(
                (string) config('services.twitter.client_id'),
                (string) config('services.twitter.client_secret'),
                decrypt($account->access_token),
                decrypt($account->access_token_secret ?? $account->refresh_token)
            );

            $params = ['text' => $post->content];
            if ($post->media_path) {
                $media = $connection->upload('media/upload', ['media' => $post->media_path]);
                $params['media']['media_ids'] = [$media->media_id_string];
            }

            $result = $connection->post('statuses/update', $params);
            $code = $connection->getLastHttpCode();

            if ($code === 200 && isset($result->id_str)) {
                $this->lastExternalId = $result->id_str;
                $external = $post->external_post_ids ?? [];
                $external['twitter'] = $result->id_str;
                $post->external_post_ids = $external;
                $post->save();
                return true;
            }
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('Twitter publish error: ' . $e->getMessage());
        }

        return false;
    }

    public function getLastExternalId(): ?string
    {
        return $this->lastExternalId;
    }

    public function delete(string $externalId): bool
    {
        return true;
    }
}
